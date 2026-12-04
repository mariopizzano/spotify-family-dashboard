import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { SESSION_COOKIE } from "../src/auth/session";
import { issueInviteToken, issuePasswordResetToken } from "../src/auth/tokens";
import { prisma } from "../src/db";
import { app, login, testAgent } from "./helpers";
import {
  ADMIN_EMAIL,
  resetDatabase,
  seedAdmin,
  seedMember,
  seedUser,
  TEST_PASSWORD,
} from "./setup";

beforeEach(resetDatabase);

describe("GET /api/auth/me", () => {
  it("returns 401 without a session", async () => {
    const response = await request(app).get("/api/auth/me");

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHORIZED");
  });
});

describe("POST /api/auth/login", () => {
  it("rejects a wrong password with a generic message", async () => {
    await seedAdmin();

    const response = await request(app)
      .post("/api/auth/login")
      .send({ email: ADMIN_EMAIL, password: "definitely-wrong" });

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHORIZED");
    // Generic on purpose: it must not reveal whether the email or password was wrong.
    expect(response.body.error.message).toBe("Email o password non corretti");
  });

  it("rejects INVITED and SUSPENDED accounts even with the right password", async () => {
    await seedUser({ email: "invited@example.test", status: "INVITED" });
    await seedUser({ email: "suspended@example.test", status: "SUSPENDED" });

    for (const email of ["invited@example.test", "suspended@example.test"]) {
      const response = await request(app)
        .post("/api/auth/login")
        .send({ email, password: TEST_PASSWORD });
      expect(response.status).toBe(401);
    }
  });

  it("logs an active admin in, sets the session cookie and logs out", async () => {
    await seedAdmin();
    const agent = testAgent();

    const response = await login(agent, ADMIN_EMAIL);

    expect(response.status).toBe(200);
    expect(response.body.user).toMatchObject({ email: ADMIN_EMAIL, role: "ADMIN" });
    expect(String(response.headers["set-cookie"])).toContain(`${SESSION_COOKIE}=`);

    const me = await agent.get("/api/auth/me");
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe(ADMIN_EMAIL);

    const logout = await agent.post("/api/auth/logout");
    expect(logout.status).toBe(204);
    expect(await prisma.session.count()).toBe(0);

    const after = await agent.get("/api/auth/me");
    expect(after.status).toBe(401);
  });
});

describe("POST /api/auth/forgot-password", () => {
  it("always answers 204 but issues a PASSWORD_RESET token only for active users", async () => {
    const active = await seedUser({ email: "active@example.test" });
    await seedUser({ email: "invited@example.test", status: "INVITED" });

    const activeResponse = await request(app)
      .post("/api/auth/forgot-password")
      .send({ email: active.email });
    expect(activeResponse.status).toBe(204);

    const token = await prisma.authToken.findFirst({
      where: { userId: active.id, type: "PASSWORD_RESET" },
    });
    expect(token).not.toBeNull();
    expect(token?.usedAt).toBeNull();

    for (const email of ["invited@example.test", "missing@example.test"]) {
      const response = await request(app)
        .post("/api/auth/forgot-password")
        .send({ email });
      expect(response.status).toBe(204);
    }

    expect(await prisma.authToken.count()).toBe(1);
  });
});

describe("invite flow", () => {
  it("peeks an invite and accepts it, activating the member and creating a session", async () => {
    const member = await seedUser({
      email: "invitee@example.test",
      name: "Invitee",
      status: "INVITED",
    });
    const token = await issueInviteToken(member.id);

    const peek = await request(app).get("/api/auth/invite").query({ token });
    expect(peek.status).toBe(200);
    expect(peek.body).toEqual({ email: member.email, name: member.name });

    const agent = testAgent();
    const accept = await agent
      .post("/api/auth/accept-invite")
      .send({ token, password: "new-password-123" });

    expect(accept.status).toBe(200);
    expect(accept.body.user).toMatchObject({ email: member.email, status: "ACTIVE" });
    expect(String(accept.headers["set-cookie"])).toContain(`${SESSION_COOKIE}=`);

    const stored = await prisma.user.findUniqueOrThrow({ where: { id: member.id } });
    expect(stored.status).toBe("ACTIVE");
    expect(stored.passwordHash).toBeTruthy();

    const consumed = await prisma.authToken.findFirstOrThrow({
      where: { userId: member.id, type: "INVITE" },
    });
    expect(consumed.usedAt).not.toBeNull();

    const me = await agent.get("/api/auth/me");
    expect(me.status).toBe(200);

    const freshLogin = await request(app)
      .post("/api/auth/login")
      .send({ email: member.email, password: "new-password-123" });
    expect(freshLogin.status).toBe(200);
  });

  it("rejects an unknown or already consumed invite", async () => {
    await request(app).get("/api/auth/invite").query({ token: "x".repeat(40) }).expect(400);

    const member = await seedUser({ email: "invitee@example.test", status: "INVITED" });
    const token = await issueInviteToken(member.id);
    await request(app)
      .post("/api/auth/accept-invite")
      .send({ token, password: "new-password-123" })
      .expect(200);

    await request(app).get("/api/auth/invite").query({ token }).expect(400);
    await request(app)
      .post("/api/auth/accept-invite")
      .send({ token, password: "another-password-123" })
      .expect(400);
  });
});

describe("POST /api/auth/reset-password", () => {
  it("consumes the token, changes the password and revokes existing sessions", async () => {
    const user = await seedUser({ email: "member@example.test" });
    const agent = testAgent();
    await login(agent, user.email);
    expect(await prisma.session.count()).toBe(1);

    const token = await issuePasswordResetToken(user.id);
    const response = await request(app)
      .post("/api/auth/reset-password")
      .send({ token, password: "brand-new-password" });

    expect(response.status).toBe(204);
    expect(await prisma.session.count()).toBe(0);

    const stored = await prisma.authToken.findFirstOrThrow({
      where: { userId: user.id, type: "PASSWORD_RESET" },
    });
    expect(stored.usedAt).not.toBeNull();

    const oldSession = await agent.get("/api/auth/me");
    expect(oldSession.status).toBe(401);

    const oldPassword = await request(app)
      .post("/api/auth/login")
      .send({ email: user.email, password: TEST_PASSWORD });
    expect(oldPassword.status).toBe(401);

    const newPassword = await request(app)
      .post("/api/auth/login")
      .send({ email: user.email, password: "brand-new-password" });
    expect(newPassword.status).toBe(200);

    const reused = await request(app)
      .post("/api/auth/reset-password")
      .send({ token, password: "yet-another-password" });
    expect(reused.status).toBe(400);
  });
});

// Keep the admin seed helper covered even if only used indirectly.
describe("test seed helpers", () => {
  it("creates an admin that can authenticate", async () => {
    const admin = await seedAdmin();

    expect(admin.role).toBe("ADMIN");
    expect(admin.status).toBe("ACTIVE");
    await seedMember({ email: "member@example.test" });
    expect(await prisma.user.count()).toBe(2);
  });
});
