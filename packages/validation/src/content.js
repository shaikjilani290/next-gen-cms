"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.pageContentSchema = exports.contentBlockSchema = exports.pageSettingsSchema = void 0;
exports.validatePageContent = validatePageContent;
const zod_1 = require("zod");
const config_1 = require("@yourcms/config");
const shared_types_1 = require("@yourcms/shared-types");
const styles_1 = require("./styles");
const safe_values_1 = require("./safe-values");
const ID_PATTERN = /^[A-Za-z0-9_-]{6,64}$/;
const TYPE_PATTERN = /^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/;
const blockBaseShape = {
    id: zod_1.z.string().regex(ID_PATTERN, "Block ids must be 6-64 url-safe characters"),
    type: zod_1.z.string().regex(TYPE_PATTERN, "Block type must be kebab-case"),
    version: zod_1.z.number().int().min(1).max(1000),
    props: zod_1.z.record(zod_1.z.unknown()),
    styles: styles_1.styleValuesSchema.optional(),
    responsive: styles_1.responsiveSchema.optional(),
    animation: styles_1.animationSchema.optional(),
    bindings: zod_1.z
        .array(zod_1.z
        .object({
        property: zod_1.z.string().regex(/^[a-zA-Z0-9_.]{1,120}$/, "Unsupported binding path"),
        expression: zod_1.z
            .string()
            .max(200)
            .regex(/^\{\{\s*[a-zA-Z_][a-zA-Z0-9_.]*(\s*\|\s*[a-zA-Z]+)?\s*\}\}$/, "Bindings must use {{ entry.field }} syntax"),
    })
        .strict())
        .max(50)
        .optional(),
    locked: zod_1.z.boolean().optional(),
};
exports.pageSettingsSchema = zod_1.z
    .object({
    title: zod_1.z.string().max(191).default("Untitled page"),
    layout: zod_1.z.string().max(120).default("standard"),
    hideHeader: zod_1.z.boolean().optional(),
    hideFooter: zod_1.z.boolean().optional(),
    fullWidth: zod_1.z.boolean().optional(),
    backgroundColor: zod_1.z.string().max(80).optional(),
    customCss: zod_1.z
        .string()
        .max(20000)
        .refine((value) => (0, safe_values_1.assertSafeCssValue)(value.replace(/[\r\n]/g, " "), true), "Global CSS contains unsupported constructs")
        .optional(),
})
    .strict();
function buildContentBlockSchema(depth) {
    const schema = zod_1.z
        .object({
        ...blockBaseShape,
        children: depth < config_1.platform.limits.maxNestingDepth
            ? zod_1.z.array(zod_1.z.lazy(() => buildContentBlockSchema(depth + 1))).max(200).optional()
            : zod_1.z.undefined(),
    })
        .strict();
    return schema;
}
exports.contentBlockSchema = buildContentBlockSchema(0);
exports.pageContentSchema = zod_1.z
    .object({
    schemaVersion: zod_1.z.literal(shared_types_1.CONTENT_SCHEMA_VERSION).or(zod_1.z.number().int().min(1).max(shared_types_1.CONTENT_SCHEMA_VERSION)),
    pageId: zod_1.z.string().max(64),
    settings: exports.pageSettingsSchema,
    blocks: zod_1.z.array(exports.contentBlockSchema).max(config_1.platform.limits.maxPageBlocks),
})
    .strict();
function walkBlocks(blocks, walk, path = "blocks", depth = 0) {
    let maxDepth = depth;
    if (!Array.isArray(blocks))
        return maxDepth;
    blocks.forEach((raw, index) => {
        const block = raw;
        const childPath = `${path}[${index}]`;
        walk(block, childPath);
        if (Array.isArray(block?.children) && block.children.length > 0) {
            maxDepth = Math.max(maxDepth, walkBlocks(block.children, walk, `${childPath}.children`, depth + 1));
        }
    });
    return maxDepth;
}
/** Validate unsafe link targets anywhere inside props. */
function checkLinks(value, path, errors, block) {
    if (typeof value === "string") {
        const keyHint = path.split(/[.[\]]+/).filter(Boolean).pop() ?? "";
        if (/^(href|url|link|ctaLink|buttonLink|target)$/i.test(keyHint) && value.trim() !== "" && !(0, safe_values_1.isSafeLink)(value)) {
            errors.push({
                path,
                code: "UNSAFE_LINK",
                message: `Link "${value.slice(0, 80)}" must be relative, https, mailto or tel`,
                blockId: block.id,
                blockType: block.type,
            });
        }
        return;
    }
    if (Array.isArray(value)) {
        value.forEach((item, index) => checkLinks(item, `${path}[${index}]`, errors, block));
        return;
    }
    if (value && typeof value === "object") {
        for (const [key, item] of Object.entries(value)) {
            checkLinks(item, `${path}.${key}`, errors, block);
        }
    }
}
/**
 * The single validation pipeline used by save, publish, theme import and
 * renderer hydration. Guarantees the renderer only ever sees safe, structured
 * content: correct shape, registered blocks, schema-valid props, allowed
 * styles and links.
 */
function validatePageContent(raw, options) {
    const errors = [];
    const warnings = [];
    const bytes = Buffer.byteLength(JSON.stringify(raw ?? null), "utf8");
    const maxBytes = options.maxBytes ?? config_1.platform.limits.maxPageJsonBytes;
    if (bytes > maxBytes) {
        errors.push({ path: "$", code: "CONTENT_TOO_LARGE", message: `Content exceeds ${Math.round(maxBytes / 1024)} KB` });
        return { valid: false, errors, warnings, stats: { blocks: 0, maxDepth: 0, unknownTypes: [], bytes } };
    }
    const parsed = exports.pageContentSchema.safeParse(raw);
    const unknownTypes = new Set();
    let stats = { blocks: 0, maxDepth: 0, unknownTypes: [], bytes };
    if (!parsed.success) {
        for (const issue of parsed.error.issues.slice(0, 50)) {
            errors.push({ path: issue.path.join("."), code: "SCHEMA", message: issue.message });
        }
        if (!raw || typeof raw !== "object" || !("blocks" in raw)) {
            return { valid: false, errors, warnings, stats };
        }
    }
    const candidate = (parsed.success ? parsed.data : raw);
    if (!Array.isArray(candidate.blocks)) {
        errors.push({ path: "blocks", code: "SCHEMA", message: "blocks must be an array" });
        return { valid: false, errors, warnings, stats };
    }
    let count = 0;
    const maxDepth = walkBlocks(candidate.blocks, (block, path) => {
        count += 1;
        const type = typeof block?.type === "string" ? block.type : undefined;
        const id = typeof block?.id === "string" ? block.id : undefined;
        if (!type)
            return;
        const definition = options.definitions.get(type);
        if (!definition) {
            unknownTypes.add(type);
            if (!options.allowUnknown) {
                errors.push({
                    path,
                    code: "UNKNOWN_BLOCK",
                    message: `Unknown block type "${type}" (plugin or theme requirement missing)`,
                    blockId: id,
                    blockType: type,
                });
            }
            else {
                warnings.push({ path, code: "UNKNOWN_BLOCK", message: `Unknown block type "${type}" kept as-is`, blockId: id, blockType: type });
            }
            return;
        }
        const result = definition.propsSchema.safeParse(block.props ?? {});
        if (!result.success) {
            for (const issue of result.error.issues.slice(0, 10)) {
                errors.push({
                    path: `${path}.props.${issue.path.join(".")}`,
                    code: "PROPS_SCHEMA",
                    message: issue.message,
                    blockId: id,
                    blockType: type,
                });
            }
        }
        checkLinks(block.props ?? {}, `${path}.props`, errors, { id, type });
    });
    stats = { blocks: count, maxDepth, unknownTypes: [...unknownTypes], bytes };
    return {
        valid: errors.length === 0,
        errors,
        warnings,
        content: errors.length === 0 && parsed.success ? parsed.data : undefined,
        stats,
    };
}
//# sourceMappingURL=content.js.map