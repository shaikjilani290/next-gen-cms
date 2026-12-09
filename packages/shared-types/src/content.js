"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PAGE_STATUSES = exports.CONTENT_SCHEMA_VERSION = void 0;
/**
 * Versioned JSON content model. This is the single source of truth shared by
 * the API, the builder and the renderer. Content JSON never contains
 * executable code: every value is data and is validated against the block
 * registry schemas.
 */
exports.CONTENT_SCHEMA_VERSION = 1;
exports.PAGE_STATUSES = ["draft", "in_review", "published", "archived"];
//# sourceMappingURL=content.js.map