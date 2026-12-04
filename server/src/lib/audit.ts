import { prisma } from "../db";

interface AuditInput {
  actorId?: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  data?: unknown;
}

/** Best-effort audit trail: never breaks the calling request. */
export async function recordAudit(input: AuditInput): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        actorId: input.actorId ?? null,
        action: input.action,
        entity: input.entity,
        entityId: input.entityId ?? null,
        data: input.data === undefined ? null : JSON.stringify(input.data),
      },
    });
  } catch (error) {
    console.error("[audit] unable to record entry", error);
  }
}
