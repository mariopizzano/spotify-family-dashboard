import { z } from "zod";

export const emailSchema = z
  .string()
  .trim()
  .min(3)
  .max(254)
  .email("Inserisci un indirizzo email valido")
  .transform((value) => value.toLowerCase());

export const passwordSchema = z
  .string()
  .min(8, "La password deve avere almeno 8 caratteri")
  .max(128, "La password è troppo lunga");

export const nameSchema = z.string().trim().min(1, "Il nome è obbligatorio").max(120);

export const idSchema = z.string().trim().min(1).max(64);

export const optionalTrimmed = z
  .string()
  .trim()
  .max(2000)
  .optional()
  .transform((value) => (value === "" ? undefined : value));

export const isoDateSchema = z
  .string()
  .datetime({ offset: true })
  .or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/))
  .transform((value) => new Date(value));

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});

export function paginationArgs(input: { page: number; pageSize: number }) {
  return {
    skip: (input.page - 1) * input.pageSize,
    take: input.pageSize,
  };
}
