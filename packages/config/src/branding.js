"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.branding = void 0;
exports.getBranding = getBranding;
exports.publicBranding = publicBranding;
const read = (key, fallback) => {
    const value = typeof process !== "undefined" ? process.env[key] : undefined;
    return value && value.trim().length > 0 ? value.trim() : fallback;
};
function getBranding() {
    const name = read("PRODUCT_NAME", "YourCMS");
    return {
        name,
        shortName: read("PRODUCT_SHORT_NAME", name),
        domain: read("PRODUCT_DOMAIN", "yourcms.local"),
        supportEmail: read("PLATFORM_SUPPORT_EMAIL", "hello@example.com"),
        platformBrandingEnabled: read("PLATFORM_BRANDING_ENABLED", "false") === "true",
        poweredByLabel: read("PRODUCT_POWERED_BY_LABEL", `Built with ${name}`),
    };
}
exports.branding = getBranding();
/** Safe subset exposed to the browser bundle. */
function publicBranding() {
    const b = getBranding();
    return b;
}
//# sourceMappingURL=branding.js.map