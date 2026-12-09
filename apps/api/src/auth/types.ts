import type { Permission } from "@yourcms/shared-types";

export interface AuthenticatedUser {
  userId: string;
  email: string;
  name: string;
  isSuperAdmin: boolean;
  organizationId: string | null;
  orgRole: string | null;
  siteId: string | null;
  siteRole: string | null;
  sessionId: string;
  permissions: Permission[];
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  accessExpiresIn: number;
  refreshExpiresAt: string;
}

export const ACCESS_TOKEN_HEADER = "authorization";
