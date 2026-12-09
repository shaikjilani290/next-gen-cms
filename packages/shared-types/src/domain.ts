export const PERMISSIONS = [
  "org:read",
  "org:manage",
  "org:billing",
  "site:create",
  "site:read",
  "site:manage",
  "site:delete",
  "page:read",
  "page:write",
  "page:publish",
  "theme:read",
  "theme:activate",
  "plugin:read",
  "plugin:manage",
  "media:read",
  "media:write",
  "collection:read",
  "collection:write",
  "form:read",
  "form:write",
  "form:submit",
  "domain:manage",
  "member:manage",
  "analytics:read",
  "platform:admin",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export const ROLE_PERMISSIONS: Record<string, Permission[]> = {
  super_admin: [...PERMISSIONS],
  owner: [
    "org:read", "org:manage", "org:billing", "site:create", "site:read", "site:manage", "site:delete",
    "page:read", "page:write", "page:publish", "theme:read", "theme:activate", "plugin:read",
    "plugin:manage", "media:read", "media:write", "collection:read", "collection:write", "form:read",
    "form:write", "form:submit", "domain:manage", "member:manage", "analytics:read",
  ],
  site_admin: [
    "org:read", "site:read", "site:manage", "page:read", "page:write", "page:publish", "theme:read",
    "theme:activate", "plugin:read", "plugin:manage", "media:read", "media:write", "collection:read",
    "collection:write", "form:read", "form:write", "form:submit", "analytics:read", "member:manage",
  ],
  editor: [
    "org:read", "site:read", "page:read", "page:write", "theme:read", "plugin:read", "media:read",
    "media:write", "collection:read", "collection:write", "form:read", "form:write", "form:submit",
  ],
  viewer: ["org:read", "site:read", "page:read", "theme:read", "plugin:read", "media:read", "form:read"],
};

export interface Paginated<T> {
  items: T[];
  meta: { page: number; pageSize: number; total: number; totalPages: number };
}

export interface ApiErrorBody {
  statusCode: number;
  error: { code: string; message: string; details?: unknown };
  requestId?: string;
}

export interface PlanEntitlements {
  maxSites: number;
  maxPagesPerSite: number;
  maxMediaBytes: number;
  maxTeamMembers: number;
  customDomains: boolean;
  brandingRemoval: boolean;
  premiumThemes: boolean;
  advancedPlugins: boolean;
  advancedSeo: boolean;
  customCode: boolean;
}

export interface PlanRecord {
  id: string;
  slug: string;
  name: string;
  description: string;
  priceMonthly: number;
  currency: string;
  trialDays: number;
  entitlements: PlanEntitlements;
  isPublic: boolean;
}

export interface SubscriptionRecord {
  id: string;
  organizationId: string;
  planId: string;
  status: "trialing" | "active" | "past_due" | "canceled" | "paused";
  currentPeriodEnd: string | null;
  provider: string;
  providerSubscriptionId: string | null;
}

export interface UsageSummary {
  sites: number;
  pages: number;
  mediaBytes: number;
  teamMembers: number;
}
