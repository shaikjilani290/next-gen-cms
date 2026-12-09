/**
 * Platform-wide behaviour flags. These are compiled-in defaults; runtime
 * toggles live in the `feature_flags` table (Super Admin can change them).
 */
export declare const platform: {
    /** Supported published route prefixes. */
    readonly paths: {
        readonly sitePreview: "/s";
        readonly apiPrefix: "/api/v1";
    };
    readonly limits: {
        readonly maxUploadBytes: number;
        readonly maxPageBlocks: 2000;
        readonly maxNestingDepth: 12;
        readonly maxPageJsonBytes: number;
        readonly maxThemeZipBytes: number;
        readonly maxThemeZipEntries: 600;
        readonly maxThemeZipUncompressedBytes: number;
        readonly maxMenuItems: 200;
    };
    readonly roles: readonly ["super_admin", "owner", "site_admin", "editor", "viewer"];
    readonly defaultPlanSlug: "free";
};
export type PlatformRole = (typeof platform.roles)[number];
//# sourceMappingURL=platform.d.ts.map