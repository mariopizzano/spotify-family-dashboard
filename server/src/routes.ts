import { Router } from "express";
import { prisma } from "./db";
import { asyncHandler } from "./lib/http";
import { authRouter } from "./auth/routes";
import { membersRouter } from "./members/routes";
import { settingsRouter } from "./settings/routes";
import { billingRouter } from "./billing/routes";
import { mailRouter } from "./mail/routes";

export const apiRouter = Router();

apiRouter.get(
  "/health",
  asyncHandler(async (_req, res) => {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ ok: true, version: "1.0.0", time: new Date().toISOString() });
  }),
);

apiRouter.use("/auth", authRouter);
apiRouter.use("/members", membersRouter);
apiRouter.use("/settings", settingsRouter);
apiRouter.use("/mail", mailRouter);
apiRouter.use(billingRouter);
