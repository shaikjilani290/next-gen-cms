"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_PLAN_SLUG = exports.PLAN_DEFINITIONS = void 0;
exports.planBySlug = planBySlug;
/** Plan catalogue. Billing providers map provider price ids onto these slugs. */
exports.PLAN_DEFINITIONS = [
    {
        slug: "free",
        name: "Free",
        description: "Try the builder with one site, up to 5 pages and 100 MB of media.",
        priceMonthly: 0,
        currency: "USD",
        trialDays: 0,
        sortOrder: 0,
        isPublic: true,
        entitlements: {
            maxSites: 1,
            maxPagesPerSite: 5,
            maxMediaBytes: 100 * 1024 * 1024,
            maxTeamMembers: 1,
            customDomains: false,
            brandingRemoval: false,
            premiumThemes: false,
            advancedPlugins: false,
            advancedSeo: false,
            customCode: false,
        },
    },
    {
        slug: "starter",
        name: "Starter",
        description: "For freelancers: 3 sites, 20 pages each, custom domains and premium themes.",
        priceMonthly: 19,
        currency: "USD",
        trialDays: 14,
        sortOrder: 1,
        isPublic: true,
        entitlements: {
            maxSites: 3,
            maxPagesPerSite: 20,
            maxMediaBytes: 2 * 1024 * 1024 * 1024,
            maxTeamMembers: 3,
            customDomains: true,
            brandingRemoval: true,
            premiumThemes: true,
            advancedPlugins: false,
            advancedSeo: true,
            customCode: false,
        },
    },
    {
        slug: "growth",
        name: "Growth",
        description: "For teams: 10 sites, unlimited pages, Plugins and the growth toolkit.",
        priceMonthly: 49,
        currency: "USD",
        trialDays: 14,
        sortOrder: 2,
        isPublic: true,
        entitlements: {
            maxSites: 10,
            maxPagesPerSite: 500,
            maxMediaBytes: 20 * 1024 * 1024 * 1024,
            maxTeamMembers: 15,
            customDomains: true,
            brandingRemoval: true,
            premiumThemes: true,
            advancedPlugins: true,
            advancedSeo: true,
            customCode: true,
        },
    },
    {
        slug: "enterprise",
        name: "Enterprise",
        description: "Custom limits, SSO, audit exports and a dedicated success manager.",
        priceMonthly: 199,
        currency: "USD",
        trialDays: 30,
        sortOrder: 3,
        isPublic: true,
        entitlements: {
            maxSites: 1000,
            maxPagesPerSite: 10000,
            maxMediaBytes: 500 * 1024 * 1024 * 1024,
            maxTeamMembers: 1000,
            customDomains: true,
            brandingRemoval: true,
            premiumThemes: true,
            advancedPlugins: true,
            advancedSeo: true,
            customCode: true,
        },
    },
];
function planBySlug(slug) {
    return exports.PLAN_DEFINITIONS.find((plan) => plan.slug === slug);
}
exports.DEFAULT_PLAN_SLUG = "free";
//# sourceMappingURL=plans.js.map