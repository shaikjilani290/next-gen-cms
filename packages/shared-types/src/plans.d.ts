import type { PlanEntitlements } from "./domain";
export interface PlanDefinition {
    slug: string;
    name: string;
    description: string;
    priceMonthly: number;
    currency: string;
    trialDays: number;
    sortOrder: number;
    isPublic: boolean;
    entitlements: PlanEntitlements;
}
/** Plan catalogue. Billing providers map provider price ids onto these slugs. */
export declare const PLAN_DEFINITIONS: PlanDefinition[];
export declare function planBySlug(slug: string): PlanDefinition | undefined;
export declare const DEFAULT_PLAN_SLUG = "free";
//# sourceMappingURL=plans.d.ts.map