/**
 * Creates (or updates) the Nginx Proxy Manager proxy host and its Let's Encrypt
 * certificate through the NPM internal API.
 *
 * It is meant to run INSIDE the NPM container, where `/data/keys.json` and the
 * `jsonwebtoken` dependency are available:
 *
 *   docker exec -i \
 *     -e DOMAIN=spotify.example.com \
 *     -e FORWARD_HOST=100.x.y.z \
 *     -e FORWARD_PORT=3000 \
 *     -e ADMIN_EMAIL=admin@example.com \
 *     root-app-1 node --input-type=module < deploy/npm-proxy.mjs
 *
 * The script signs a short-lived admin JWT with the instance private key, so it
 * does not need the NPM password and does not change any account.
 */
import fs from "node:fs";
import jwt from "jsonwebtoken";

const BASE = process.env.NPM_API ?? "http://127.0.0.1:81/api";
const DOMAIN = process.env.DOMAIN;
const FORWARD_HOST = process.env.FORWARD_HOST;
const FORWARD_PORT = Number(process.env.FORWARD_PORT ?? 3000);

if (!DOMAIN || !FORWARD_HOST) {
  console.error("DOMAIN and FORWARD_HOST are required");
  process.exit(1);
}

const keys = JSON.parse(fs.readFileSync("/data/keys.json", "utf8"));
const token = jwt.sign(
  { iss: "api", attrs: { id: 1 }, scope: ["user"], jti: `setup-${Date.now()}` },
  keys.key,
  { algorithm: "RS256", expiresIn: "30m" },
);

const headers = {
  Authorization: `Bearer ${token}`,
  "Content-Type": "application/json",
  Accept: "application/json",
};

async function request(method, path, body) {
  const response = await fetch(BASE + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  if (!response.ok) {
    throw new Error(`${method} ${path} -> ${response.status}: ${text.slice(0, 500)}`);
  }
  return data;
}

const basePayload = {
  domain_names: [DOMAIN],
  forward_scheme: "http",
  forward_host: FORWARD_HOST,
  forward_port: FORWARD_PORT,
  caching_enabled: false,
  block_exploits: true,
  advanced_config: "",
  allow_websocket_upgrade: true,
  http2_support: true,
  enabled: true,
  locations: [],
  hsts_enabled: false,
  hsts_subdomains: false,
  ssl_forced: false,
  certificate_id: 0,
  meta: {},
};

const hosts = await request("GET", "/nginx/proxy-hosts");
const existing = hosts.find((host) =>
  (host.domain_names ?? []).map((name) => name.toLowerCase()).includes(DOMAIN.toLowerCase()),
);

let host;
if (existing) {
  console.log(`[npm] updating proxy host #${existing.id}`);
  host = await request("PUT", `/nginx/proxy-hosts/${existing.id}`, {
    ...basePayload,
    certificate_id: existing.certificate_id ?? 0,
  });
} else {
  console.log("[npm] creating proxy host");
  host = await request("POST", "/nginx/proxy-hosts", basePayload);
}

let certificateId = host.certificate_id ?? 0;
if (!certificateId || certificateId === 0) {
  console.log("[npm] requesting Let's Encrypt certificate (HTTP challenge)");
  const certificate = await request("POST", "/nginx/certificates", {
    provider: "letsencrypt",
    domain_names: [DOMAIN],
    meta: {
      dns_challenge: false,
    },
  });
  certificateId = certificate.id;
}

console.log(`[npm] enabling HTTPS for ${DOMAIN}`);
host = await request("PUT", `/nginx/proxy-hosts/${host.id}`, {
  ...basePayload,
  certificate_id: certificateId,
  ssl_forced: true,
});

console.log(
  JSON.stringify(
    {
      domain: DOMAIN,
      proxyHostId: host.id,
      certificateId,
      forward: `http://${FORWARD_HOST}:${FORWARD_PORT}`,
      sslForced: host.ssl_forced,
    },
    null,
    2,
  ),
);
