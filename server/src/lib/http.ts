import type { NextFunction, Request, RequestHandler, Response } from "express";
import { ZodError, type ZodType } from "zod";
import { Prisma } from "@prisma/client";
import { env } from "../env";

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (message = "Richiesta non valida", details?: unknown) =>
  new ApiError(400, "BAD_REQUEST", message, details);

export const unauthorized = (message = "Accesso richiesto") =>
  new ApiError(401, "UNAUTHORIZED", message);

export const forbidden = (message = "Non autorizzato") =>
  new ApiError(403, "FORBIDDEN", message);

export const notFound = (message = "Risorsa non trovata") =>
  new ApiError(404, "NOT_FOUND", message);

export const conflict = (message = "Conflitto", details?: unknown) =>
  new ApiError(409, "CONFLICT", message, details);

export function asyncHandler(
  handler: (req: Request, res: Response, next: NextFunction) => unknown,
): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

export function parseBody<T>(schema: ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new ApiError(400, "VALIDATION_ERROR", "Dati non validi", result.error.issues);
  }
  return result.data;
}

export function parseQuery<T>(schema: ZodType<T>, data: unknown): T {
  return parseBody(schema, data);
}

export function errorHandler(
  error: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (res.headersSent) {
    return;
  }

  if (error instanceof ApiError) {
    res.status(error.status).json({
      error: { code: error.code, message: error.message, details: error.details },
    });
    return;
  }

  if (error instanceof ZodError) {
    res.status(400).json({
      error: { code: "VALIDATION_ERROR", message: "Dati non validi", details: error.issues },
    });
    return;
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") {
      res.status(409).json({
        error: { code: "DUPLICATE", message: "Esiste già un elemento con questi dati" },
      });
      return;
    }
    if (error.code === "P2025") {
      res.status(404).json({ error: { code: "NOT_FOUND", message: "Risorsa non trovata" } });
      return;
    }
  }

  console.error("[api] unhandled error", error);
  res.status(500).json({
    error: {
      code: "INTERNAL_ERROR",
      message:
        env.NODE_ENV === "production"
          ? "Errore interno del server"
          : error instanceof Error
            ? error.message
            : String(error),
    },
  });
}
