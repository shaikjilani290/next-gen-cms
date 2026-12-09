"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.platform = void 0;
/**
 * Platform-wide behaviour flags. These are compiled-in defaults; runtime
 * toggles live in the `feature_flags` table (Super Admin can change them).
 */
exports.platform = {
    /** Supported published route prefixes. */
    paths: {
        sitePreview: "/s",
        apiPrefix: "/api/v1",
    },
    limits: {
        maxUploadBytes: 25 * 1024 * 1024,
        maxPageBlocks: 2000,
        maxNestingDepth: 12,
        maxPageJsonBytes: 512 * 1024,
        maxThemeZipBytes: 40 * 1024 * 1024,
        maxThemeZipEntries: 600,
        maxThemeZipUncompressedBytes: 200 * 1024 * 1024,
        maxMenuItems: 200,
    },
    roles: ["super_admin", "owner", "site_admin", "editor", "viewer"],
    defaultPlanSlug: "free",
};
//# sourceMappingURL=platform.js.map