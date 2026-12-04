import type { User } from "@prisma/client";
import { prisma } from "../db";
import { env } from "../env";
import type { PublicUser } from "../auth/types";
import { toPublicUser } from "../auth/types";
import { issueInviteToken, issuePasswordResetToken } from "../auth/tokens";
import { sendInviteEmail, sendPasswordResetEmail } from "../mail/service";
import type { UserStatus } from "../lib/constants";
import { debtDueDateCutoff } from "../billing/debt";
import { getSettings } from "../settings/service";

export interface MemberDto extends PublicUser {
  balanceCents: number;
  chargedCents: number;
  paidCents: number;
  openCharges: number;
  lastPaymentAt: string | null;
}

/** Minimal charge/payment shape needed to compute member aggregates. */
type MemberUser = User & {
  charges: Array<{
    amountCents: number;
    paidCents: number;
    waived: boolean;
    status: string;
    dueDate: Date;
  }>;
  payments: Array<{ paidAt: Date }>;
};

const memberInclude = {
  charges: {
    select: {
      amountCents: true,
      paidCents: true,
      waived: true,
      status: true,
      dueDate: true,
    },
  },
  payments: {
    select: { paidAt: true },
    orderBy: { paidAt: "desc" as const },
    take: 1,
  },
};

export function serializeMember(user: MemberUser, debtCutoff?: Date): MemberDto {
  let chargedCents = 0;
  let paidCents = 0;
  let openCharges = 0;
  // "Saldo" is the amount that is actually due now: quotas of the current month
  // exist from day 1 but only count as debt from `debtLeadDays` before dueDate.
  let balanceCents = 0;

  for (const charge of user.charges) {
    if (!charge.waived) {
      chargedCents += charge.amountCents;
    }
    paidCents += charge.paidCents;
    if (charge.status === "PENDING" || charge.status === "PARTIAL") {
      openCharges += 1;
    }
    if (
      !charge.waived &&
      (!debtCutoff || charge.dueDate.getTime() < debtCutoff.getTime())
    ) {
      balanceCents += charge.amountCents - charge.paidCents;
    }
  }

  return {
    ...toPublicUser(user),
    balanceCents,
    chargedCents,
    paidCents,
    openCharges,
    lastPaymentAt: user.payments[0]?.paidAt.toISOString() ?? null,
  };
}

/** Serialize a member using the debt cutoff currently configured in settings. */
export async function serializeMemberWithCurrentDebt(
  user: MemberUser,
): Promise<MemberDto> {
  const settings = await getSettings();
  const cutoff = debtDueDateCutoff(new Date(), settings.debtLeadDays, settings.timezone);
  return serializeMember(user, cutoff);
}

export interface MemberFilters {
  q?: string;
  status?: UserStatus;
}

/** Family members (MEMBER and ADMIN): the admin is also part of the plan. */
export async function listMembers(filters: MemberFilters = {}): Promise<MemberDto[]> {
  const settings = await getSettings();
  const debtCutoff = debtDueDateCutoff(new Date(), settings.debtLeadDays, settings.timezone);
  const users = await prisma.user.findMany({
    where: {
      role: { in: ["MEMBER", "ADMIN"] },
      ...(filters.status ? { status: filters.status } : {}),
    },
    include: memberInclude,
    orderBy: { name: "asc" },
  });

  // SQLite `contains` is not locale-aware; filter case-insensitively in JS.
  const q = filters.q?.trim().toLowerCase();
  const filtered = q
    ? users.filter(
        (user) =>
          user.name.toLowerCase().includes(q) || user.email.toLowerCase().includes(q),
      )
    : users;

  return filtered.map((user) => serializeMember(user, debtCutoff));
}

/** Find a family member by id (MEMBER or ADMIN); null when missing. */
export function findMember(id: string): Promise<MemberUser | null> {
  return prisma.user.findFirst({
    where: { id, role: { in: ["MEMBER", "ADMIN"] } },
    include: memberInclude,
  });
}

export async function getMemberDetail(id: string) {
  const user = await findMember(id);
  if (!user) {
    return null;
  }

  const settings = await getSettings();
  const debtCutoff = debtDueDateCutoff(new Date(), settings.debtLeadDays, settings.timezone);

  const [charges, payments, reports] = await Promise.all([
    prisma.charge.findMany({
      where: { userId: id },
      include: { period: true },
      orderBy: [{ dueDate: "desc" }, { createdAt: "desc" }],
      take: 60,
    }),
    prisma.payment.findMany({
      where: { userId: id },
      include: {
        allocations: {
          include: { charge: { include: { period: true } } },
        },
      },
      orderBy: [{ paidAt: "desc" }, { createdAt: "desc" }],
      take: 60,
    }),
    prisma.paymentReport.findMany({
      where: { userId: id },
      include: { charge: { include: { period: true } } },
      orderBy: { createdAt: "desc" },
      take: 60,
    }),
  ]);

  return {
    member: serializeMember(user, debtCutoff),
    charges,
    payments,
    reports,
  };
}

interface MailTarget {
  id: string;
  name: string;
  email: string;
}

/** Issue an invite token and send the email; returns whether it went out. */
export async function sendMemberInvite(user: MailTarget): Promise<boolean> {
  const token = await issueInviteToken(user.id);
  const link = `${env.APP_URL}/invite?token=${encodeURIComponent(token)}`;
  try {
    const result = await sendInviteEmail(user, link);
    return result.ok;
  } catch (error) {
    console.error("[members] unable to send invite email", error);
    return false;
  }
}

/** Issue a password reset token and send the email; returns whether it went out. */
export async function sendMemberPasswordReset(user: MailTarget): Promise<boolean> {
  const token = await issuePasswordResetToken(user.id);
  const link = `${env.APP_URL}/reset-password?token=${encodeURIComponent(token)}`;
  try {
    const result = await sendPasswordResetEmail(user, link);
    return result.ok;
  } catch (error) {
    console.error("[members] unable to send password reset email", error);
    return false;
  }
}
