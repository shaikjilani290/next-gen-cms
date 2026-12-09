"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ROLE_PERMISSIONS = exports.PERMISSIONS = void 0;
exports.PERMISSIONS = [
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
];
exports.ROLE_PERMISSIONS = {
    super_admin: [...exports.PERMISSIONS],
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
//# sourceMappingURL=domain.js.map