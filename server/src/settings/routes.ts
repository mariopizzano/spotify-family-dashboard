import { Router } from "express";
import { z } from "zod";
import { asyncHandler, parseBody } from "../lib/http";
import { requireAdmin, requireAuth } from "../auth/session";
import { getSettings, serializeSettings, updateSettings } from "./service";

const daysArray = z.array(z.number().int().min(0).max(90)).max(10);

const updateSchema = z.object({
  planName: z.string().trim().min(1).max(80).optional(),
  monthlyCostCents: z.number().int().min(0).max(1_000_000).optional(),
  currency: z.string().trim().min(3).max(3).optional(),
  billingDay: z.number().int().min(1).max(28).optional(),
  dueDay: z.number().int().min(1).max(28).optional(),
  debtLeadDays: z.number().int().min(0).max(28).optional(),
  reminderBeforeDays: daysArray.optional(),
  reminderAfterDays: daysArray.optional(),
  emailFrom: z.string().trim().email().max(200).optional(),
  emailReplyTo: z.string().trim().email().max(200).nullable().optional(),
  iban: z.string().trim().max(34).nullable().optional(),
  accountHolder: z.string().trim().max(120).nullable().optional(),
  bankEnabled: z.boolean().optional(),
  cashEnabled: z.boolean().optional(),
  paymentInstructions: z.string().trim().max(2000).nullable().optional(),
  locale: z.enum(["it", "en"]).optional(),
  timezone: z.string().trim().max(60).optional(),
  registrationOpen: z.boolean().optional(),
});

export const settingsRouter = Router();

settingsRouter.get(
  "/public",
  requireAuth,
  asyncHandler(async (_req, res) => {
    const settings = await getSettings();
    res.json({
      payment: {
        planName: settings.planName,
        currency: settings.currency,
        iban: settings.iban,
        accountHolder: settings.accountHolder,
        bankEnabled: settings.bankEnabled,
        cashEnabled: settings.cashEnabled,
        paymentInstructions: settings.paymentInstructions,
      },
    });
  }),
);

settingsRouter.get(
  "/",
  requireAdmin,
  asyncHandler(async (_req, res) => {
    res.json({ settings: serializeSettings(await getSettings()) });
  }),
);

settingsRouter.put(
  "/",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const input = parseBody(updateSchema, req.body);
    const settings = await updateSettings(input);
    res.json({ settings: serializeSettings(settings) });
  }),
);
