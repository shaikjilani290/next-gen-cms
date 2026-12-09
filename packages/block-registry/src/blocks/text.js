"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.inlineSchema = void 0;
const zod_1 = require("zod");
const validation_1 = require("@yourcms/validation");
const registry_1 = require("../registry");
const headingLevel = zod_1.z.number().int().min(1).max(6).default(2);
const alignEnum = zod_1.z.enum(["left", "center", "right"]);
const toneEnum = zod_1.z.enum(["default", "muted", "primary", "accent", "inverted"]);
/** Inline rich text is a restricted subset: bold, italic, links. No HTML. */
exports.inlineSchema = zod_1.z
    .object({
    text: zod_1.z.string().max(4000).default(""),
    bold: zod_1.z.boolean().optional(),
    italic: zod_1.z.boolean().optional(),
    link: zod_1.z.string().max(2048).optional(),
    code: zod_1.z.boolean().optional(),
})
    .strict();
registry_1.blockRegistry.register({
    type: "heading",
    version: 1,
    label: "Heading",
    description: "Semantic H1-H6 with emphasis, alignment and animation.",
    category: "text",
    icon: "type",
    tags: ["text", "heading", "hero"],
    container: false,
    schema: zod_1.z
        .object({
        text: zod_1.z.string().min(1).max(400),
        level: headingLevel,
        align: alignEnum.default("left"),
        tone: toneEnum.default("default"),
        size: zod_1.z.enum(["xs", "sm", "md", "lg", "xl", "display"]).default("lg"),
        weight: zod_1.z.enum(["normal", "medium", "semibold", "bold"]).default("bold"),
        balance: zod_1.z.boolean().default(false),
        gradient: zod_1.z.boolean().default(false),
        underlineAccent: zod_1.z.boolean().default(false),
    })
        .strict(),
    defaults: { level: 2, align: "left", tone: "default", size: "lg", weight: "bold", balance: false, gradient: false, underlineAccent: false },
    props: [
        { key: "text", label: "Text", type: "text", group: "content", default: "A headline that sells the idea" },
        { key: "level", label: "Heading level", type: "select", group: "content", default: 2, options: [
                { label: "H1", value: "1" }, { label: "H2", value: "2" }, { label: "H3", value: "3" },
                { label: "H4", value: "4" }, { label: "H5", value: "5" }, { label: "H6", value: "6" },
            ] },
        { key: "size", label: "Size", type: "select", group: "style", default: "lg", options: [
                { label: "XS", value: "xs" }, { label: "Small", value: "sm" }, { label: "Medium", value: "md" },
                { label: "Large", value: "lg" }, { label: "XL", value: "xl" }, { label: "Display", value: "display" },
            ] },
        { key: "weight", label: "Weight", type: "select", group: "style", default: "bold", options: [
                { label: "Normal", value: "normal" }, { label: "Medium", value: "medium" },
                { label: "Semibold", value: "semibold" }, { label: "Bold", value: "bold" },
            ] },
        { key: "align", label: "Alignment", type: "select", group: "style", default: "left", options: [
                { label: "Left", value: "left" }, { label: "Center", value: "center" }, { label: "Right", value: "right" },
            ] },
        { key: "tone", label: "Tone", type: "select", group: "style", default: "default", options: [
                { label: "Default", value: "default" }, { label: "Muted", value: "muted" }, { label: "Primary", value: "primary" },
                { label: "Accent", value: "accent" }, { label: "Inverted", value: "inverted" },
            ] },
        { key: "gradient", label: "Gradient text", type: "boolean", group: "style", default: false },
        { key: "underlineAccent", label: "Accent underline", type: "boolean", group: "style", default: false },
        { key: "balance", label: "Balance line breaks", type: "boolean", group: "style", default: false },
    ],
    source: "builtin",
});
registry_1.blockRegistry.register({
    type: "paragraph",
    version: 1,
    label: "Paragraph",
    description: "Body copy with lead/intro scale and safe inline formatting.",
    category: "text",
    icon: "align-left",
    tags: ["text", "copy"],
    container: false,
    schema: zod_1.z
        .object({
        text: zod_1.z.string().max(8000),
        size: zod_1.z.enum(["xs", "sm", "md", "lg"]).default("md"),
        align: alignEnum.default("left"),
        tone: toneEnum.default("default"),
        lead: zod_1.z.boolean().default(false),
        maxWidth: zod_1.z.enum(["none", "prose", "narrow"]).default("prose"),
        allowMarkdown: zod_1.z.boolean().default(false),
    })
        .strict(),
    defaults: { text: "", size: "md", align: "left", tone: "default", lead: false, maxWidth: "prose", allowMarkdown: false },
    props: [
        { key: "text", label: "Text", type: "textarea", group: "content", default: "Describe your offering in a sentence or two." },
        { key: "size", label: "Size", type: "select", group: "style", default: "md", options: [
                { label: "XS", value: "xs" }, { label: "Small", value: "sm" }, { label: "Medium", value: "md" }, { label: "Large", value: "lg" },
            ] },
        { key: "lead", label: "Intro style", type: "boolean", group: "style", default: false },
        { key: "align", label: "Alignment", type: "select", group: "style", default: "left", options: [
                { label: "Left", value: "left" }, { label: "Center", value: "center" }, { label: "Right", value: "right" },
            ] },
        { key: "tone", label: "Tone", type: "select", group: "style", default: "default", options: [
                { label: "Default", value: "default" }, { label: "Muted", value: "muted" }, { label: "Primary", value: "primary" },
                { label: "Accent", value: "accent" }, { label: "Inverted", value: "inverted" },
            ] },
        { key: "allowMarkdown", label: "Allow simple markdown", type: "boolean", group: "content", default: false,
            description: "**bold**, *italic* and [links](https://example.com) only" },
    ],
    source: "builtin",
});
registry_1.blockRegistry.register({
    type: "rich-text",
    version: 1,
    label: "Rich text",
    description: "Structured document (headings, lists, quotes, code, links) - never raw HTML.",
    category: "text",
    icon: "text-cursor-input",
    tags: ["text", "article", "blog"],
    container: false,
    schema: zod_1.z
        .object({
        document: zod_1.z
            .array(zod_1.z
            .discriminatedUnion("kind", [
            zod_1.z.object({ kind: zod_1.z.literal("heading"), level: zod_1.z.number().int().min(2).max(4), text: zod_1.z.string().max(400) }).strict(),
            zod_1.z.object({ kind: zod_1.z.literal("paragraph"), spans: zod_1.z.array(exports.inlineSchema).min(1).max(400) }).strict(),
            zod_1.z
                .object({
                kind: zod_1.z.literal("list"),
                ordered: zod_1.z.boolean().default(false),
                items: zod_1.z.array(zod_1.z.array(exports.inlineSchema)).min(1).max(100),
            })
                .strict(),
            zod_1.z.object({ kind: zod_1.z.literal("quote"), spans: zod_1.z.array(exports.inlineSchema).min(1).max(200), cite: zod_1.z.string().max(200).optional() }).strict(),
            zod_1.z.object({ kind: zod_1.z.literal("code"), language: zod_1.z.string().max(30).optional(), code: zod_1.z.string().max(20000) }).strict(),
            zod_1.z.object({ kind: zod_1.z.literal("image"), mediaId: zod_1.z.string().max(64).optional(), src: zod_1.z.string().max(2048).optional(), alt: zod_1.z.string().max(300), caption: zod_1.z.string().max(300).optional() }).strict(),
            zod_1.z.object({ kind: zod_1.z.literal("divider") }).strict(),
        ])
            .refine((node) => {
            if (node.kind !== "image")
                return true;
            return Boolean(node.mediaId || node.src);
        }, "An image needs mediaId or src"))
            .max(500),
    })
        .strict(),
    defaults: { document: [{ kind: "paragraph", spans: [{ text: "Start writing your story here." }] }] },
    props: [
        { key: "document", label: "Document", type: "richtext", group: "content" },
    ],
    source: "builtin",
});
registry_1.blockRegistry.register({
    type: "badge",
    version: 1,
    label: "Badge",
    description: "Small pill for tags, statuses and eyebrows.",
    category: "text",
    icon: "tag",
    tags: ["text", "label"],
    container: false,
    schema: zod_1.z
        .object({
        text: zod_1.z.string().min(1).max(60),
        tone: zod_1.z.enum(["neutral", "primary", "accent", "success", "warning"]).default("primary"),
        icon: zod_1.z.string().max(60).optional(),
        dot: zod_1.z.boolean().default(false),
    })
        .strict(),
    defaults: { text: "New", tone: "primary", dot: false },
    props: [
        { key: "text", label: "Text", type: "text", group: "content", default: "New" },
        { key: "tone", label: "Tone", type: "select", group: "style", default: "primary", options: [
                { label: "Neutral", value: "neutral" }, { label: "Primary", value: "primary" }, { label: "Accent", value: "accent" },
                { label: "Success", value: "success" }, { label: "Warning", value: "warning" },
            ] },
        { key: "dot", label: "Show dot", type: "boolean", group: "style", default: false },
        { key: "icon", label: "Icon", type: "icon", group: "style" },
    ],
    source: "builtin",
});
registry_1.blockRegistry.register({
    type: "quote",
    version: 1,
    label: "Quote",
    description: "Pull quote or testimonial excerpt with citation.",
    category: "text",
    icon: "quote",
    tags: ["text", "testimonial"],
    container: false,
    schema: zod_1.z
        .object({
        text: zod_1.z.string().min(1).max(1200),
        author: zod_1.z.string().max(120).optional(),
        role: zod_1.z.string().max(120).optional(),
        avatarMediaId: zod_1.z.string().max(64).optional(),
        align: alignEnum.default("left"),
        tone: validation_1.zHexOrTokenColor.optional(),
    })
        .strict(),
    defaults: { text: "This platform replaced three separate tools for us.", align: "left" },
    props: [
        { key: "text", label: "Quote", type: "textarea", group: "content", default: "This platform replaced three separate tools for us." },
        { key: "author", label: "Author", type: "text", group: "content" },
        { key: "role", label: "Role / company", type: "text", group: "content" },
        { key: "avatarMediaId", label: "Avatar", type: "media", group: "content" },
        { key: "align", label: "Alignment", type: "select", group: "style", default: "left", options: [
                { label: "Left", value: "left" }, { label: "Center", value: "center" }, { label: "Right", value: "right" },
            ] },
    ],
    source: "builtin",
});
registry_1.blockRegistry.register({
    type: "list",
    version: 1,
    label: "List",
    description: "Bulleted or numbered list with optional icons.",
    category: "text",
    icon: "list",
    tags: ["text", "feature"],
    container: false,
    schema: zod_1.z
        .object({
        items: zod_1.z.array(zod_1.z.object({ text: zod_1.z.string().min(1).max(600), icon: zod_1.z.string().max(60).optional() }).strict()).min(1).max(40),
        ordered: zod_1.z.boolean().default(false),
        columns: zod_1.z.number().int().min(1).max(3).default(1),
    })
        .strict(),
    defaults: { items: [{ text: "First benefit" }, { text: "Second benefit" }, { text: "Third benefit" }], ordered: false, columns: 1 },
    props: [
        { key: "items", label: "Items", type: "repeater", group: "content", maxItems: 40, itemFields: [
                { key: "text", label: "Text", type: "text", group: "content" },
                { key: "icon", label: "Icon", type: "icon", group: "style" },
            ] },
        { key: "ordered", label: "Numbered", type: "boolean", group: "style", default: false },
        { key: "columns", label: "Columns", type: "number", group: "style", default: 1, min: 1, max: 3 },
    ],
    source: "builtin",
});
//# sourceMappingURL=text.js.map