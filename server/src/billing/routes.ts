import { Router } from "express";
import { periodsRouter, chargesRouter } from "./periods";
import { paymentsRouter } from "./payments";
import { reportsRouter } from "./reports";
import { dashboardRouter } from "./dashboard";
import { meRouter } from "../me/routes";

export const billingRouter = Router();

billingRouter.use("/periods", periodsRouter);
billingRouter.use("/charges", chargesRouter);
billingRouter.use("/payments", paymentsRouter);
billingRouter.use("/reports", reportsRouter);
billingRouter.use("/dashboard", dashboardRouter);
billingRouter.use("/me", meRouter);
