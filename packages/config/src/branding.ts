/**
 * Central product branding. NOTHING in the applications hardcodes the product
 * name: every surface reads it from here (which reads the environment).
 */
export interface Branding {
  name: string;
  shortName: string;
  domain: string;
  supportEmail: string;
  platformBrandingEnabled: boolean;
  poweredByLabel: string;
}

const read = (key: string, fallback: string): string => {
  const value = typeof process !== "undefined" ? process.env[key] : undefined;
  return value && value.trim().length > 0 ? value.trim() : fallback;
};

export function getBranding(): Branding {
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

export const branding = getBranding();

/** Safe subset exposed to the browser bundle. */
export function publicBranding(): Branding {
  const b = getBranding();
  return b;
}
