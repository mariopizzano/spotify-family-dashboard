import fs from "node:fs";
import path from "node:path";
import express, { type Express, type NextFunction, type Request, type Response } from "express";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import morgan from "morgan";
import { rateLimit } from "express-rate-limit";
import { env } from "./env";
import { attachSession } from "./auth/session";
import { apiRouter } from "./routes";
import { errorHandler } from "./lib/http";

function originGuard(req: Request, res: Response, next: NextFunction): void {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    next();
    return;
  }

  const origin = req.header("origin");
  if (!origin) {
    next();
    return;
  }

  try {
    const originUrl = new URL(origin);
    const host = req.header("host");
    const allowed = new Set([
      new URL(env.APP_URL).origin,
      "http://localhost:5173",
      "http://127.0.0.1:5173",
    ]);
    if (allowed.has(originUrl.origin) || (host && originUrl.host === host)) {
      next();
      return;
    }
  } catch {
    // fall through
  }

  res.status(403).json({
    error: { code: "BAD_ORIGIN", message: "Origine non consentita" },
  });
}

export function createApp(): Express {
  const app = express();

  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }));
  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ extended: false }));
  app.use(cookieParser());

  if (env.NODE_ENV !== "test") {
    app.use(morgan(env.NODE_ENV === "production" ? "combined" : "dev"));
  }

  app.use("/api", originGuard);
  app.use(
    "/api",
    rateLimit({
      windowMs: 60 * 1000,
      limit: env.NODE_ENV === "test" ? 10_000 : 600,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      skip: () => env.NODE_ENV === "test",
    }),
  );
  app.use("/api", attachSession, apiRouter);

  const webDist = path.resolve(__dirname, "../../web/dist");
  if (fs.existsSync(webDist)) {
    app.use(
      express.static(webDist, {
        index: false,
        setHeaders(res, filePath) {
          if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
          }
        },
      }),
    );

    app.use((req, res, next) => {
      if (req.method !== "GET" || req.path.startsWith("/api")) {
        next();
        return;
      }
      res.sendFile(path.join(webDist, "index.html"));
    });
  }

  app.use((_req, res) => {
    res.status(404).json({ error: { code: "NOT_FOUND", message: "Not found" } });
  });

  app.use(errorHandler);
  return app;
}
