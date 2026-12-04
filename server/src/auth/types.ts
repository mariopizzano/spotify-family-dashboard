import type { User } from "@prisma/client";
import type { UserRole, UserStatus } from "../lib/constants";

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  status: UserStatus;
  spotifyName: string | null;
  joinedAt: string;
}

export interface PublicUser extends SessionUser {
  createdAt: string;
}

export function toSessionUser(user: User): SessionUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role as UserRole,
    status: user.status as UserStatus,
    spotifyName: user.spotifyName,
    joinedAt: user.joinedAt.toISOString(),
  };
}

export function toPublicUser(user: User): PublicUser {
  return {
    ...toSessionUser(user),
    createdAt: user.createdAt.toISOString(),
  };
}
