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
export declare function getBranding(): Branding;
export declare const branding: Branding;
/** Safe subset exposed to the browser bundle. */
export declare function publicBranding(): Branding;
//# sourceMappingURL=branding.d.ts.map