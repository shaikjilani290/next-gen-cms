"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const zod_1 = require("zod");
const registry_1 = require("../registry");
const text_1 = require("./text");
const mediaRef = zod_1.z
    .object({
    mediaId: zod_1.z.string().max(64).optional(),
    src: zod_1.z.string().max(2048).optional(),
    alt: zod_1.z.string().max(300).default(""),
})
    .strict();
registry_1.blockRegistry.register({
    type: "image",
    version: 1,
    label: "Image",
    description: "Media library image with sizing, radius, overlay and caption.",
    category: "media",
    icon: "image",
    tags: ["media", "image"],
    container: false,
    schema: zod_1.z
        .object({
        mediaId: zod_1.z.string().max(64).optional(),
        src: zod_1.z.string().max(2048).optional(),
        alt: zod_1.z.string().max(300).default(""),
        caption: zod_1.z.string().max(400).optional(),
        link: zod_1.z.string().max(2048).optional(),
        ratio: zod_1.z.enum(["auto", "1:1", "4:3", "3:2", "16:9", "21:9", "3:4", "9:16"]).default("auto"),
        radius: zod_1.z.enum(["none", "sm", "md", "lg", "xl", "full"]).default("lg"),
        fit: zod_1.z.enum(["cover", "contain"]).default("cover"),
        shadow: zod_1.z.enum(["none", "sm", "md", "lg"]).default("none"),
        zoomOnHover: zod_1.z.boolean().default(false),
        overlay: zod_1.z.enum(["none", "dark", "gradient"]).default("none"),
        priority: zod_1.z.boolean().default(false),
    })
        .strict()
        .refine((value) => Boolean(value.mediaId || value.src), "Pick an image from the media library"),
    defaults: { alt: "", ratio: "auto", radius: "lg", fit: "cover", shadow: "none", zoomOnHover: false, overlay: "none", priority: false },
    props: [
        { key: "mediaId", label: "Image", type: "media", group: "content" },
        { key: "alt", label: "Alt text", type: "text", group: "content", description: "Required for accessible pages" },
        { key: "caption", label: "Caption", type: "text", group: "content" },
        { key: "link", label: "Link", type: "url", group: "behavior" },
        { key: "ratio", label: "Aspect ratio", type: "select", group: "style", default: "auto", options: [
                { label: "Auto", value: "auto" }, { label: "1:1", value: "1:1" }, { label: "4:3", value: "4:3" },
                { label: "3:2", value: "3:2" }, { label: "16:9", value: "16:9" }, { label: "21:9", value: "21:9" },
                { label: "3:4", value: "3:4" }, { label: "9:16", value: "9:16" },
            ] },
        { key: "radius", label: "Corner radius", type: "select", group: "style", default: "lg", options: [
                { label: "None", value: "none" }, { label: "Small", value: "sm" }, { label: "Medium", value: "md" },
                { label: "Large", value: "lg" }, { label: "Extra large", value: "xl" }, { label: "Circle", value: "full" },
            ] },
        { key: "fit", label: "Object fit", type: "select", group: "style", default: "cover", options: [
                { label: "Cover", value: "cover" }, { label: "Contain", value: "contain" },
            ] },
        { key: "shadow", label: "Shadow", type: "select", group: "style", default: "none", options: [
                { label: "None", value: "none" }, { label: "Small", value: "sm" }, { label: "Medium", value: "md" }, { label: "Large", value: "lg" },
            ] },
        { key: "overlay", label: "Overlay", type: "select", group: "style", default: "none", options: [
                { label: "None", value: "none" }, { label: "Dark", value: "dark" }, { label: "Gradient", value: "gradient" },
            ] },
        { key: "zoomOnHover", label: "Zoom on hover", type: "boolean", group: "style", default: false },
        { key: "priority", label: "Load eagerly (LCP)", type: "boolean", group: "behavior", default: false },
    ],
    source: "builtin",
});
registry_1.blockRegistry.register({
    type: "gallery",
    version: 1,
    label: "Gallery",
    description: "Image grid with lightbox support and responsive column counts.",
    category: "media",
    icon: "images",
    tags: ["media", "gallery", "portfolio"],
    container: false,
    schema: zod_1.z
        .object({
        items: zod_1.z.array(mediaRef).min(1).max(60),
        columns: zod_1.z.object({ base: zod_1.z.number().int().min(1).max(6).default(3), tablet: zod_1.z.number().int().min(1).max(4).default(2), mobile: zod_1.z.number().int().min(1).max(2).default(1) }).strict().default({ base: 3, tablet: 2, mobile: 1 }),
        gap: zod_1.z.enum(["sm", "md", "lg"]).default("md"),
        radius: zod_1.z.enum(["none", "sm", "md", "lg", "xl"]).default("lg"),
        lightbox: zod_1.z.boolean().default(true),
        ratio: zod_1.z.enum(["1:1", "4:3", "16:9", "3:4"]).default("4:3"),
    })
        .strict(),
    defaults: { items: [], columns: { base: 3, tablet: 2, mobile: 1 }, gap: "md", radius: "lg", lightbox: true, ratio: "4:3" },
    props: [
        { key: "items", label: "Images", type: "media", group: "content", maxItems: 60 },
        { key: "columns.base", label: "Columns (desktop)", type: "number", group: "style", default: 3, min: 1, max: 6 },
        { key: "gap", label: "Gap", type: "select", group: "style", default: "md", options: [
                { label: "Small", value: "sm" }, { label: "Medium", value: "md" }, { label: "Large", value: "lg" },
            ] },
        { key: "radius", label: "Corner radius", type: "select", group: "style", default: "lg", options: [
                { label: "None", value: "none" }, { label: "Small", value: "sm" }, { label: "Medium", value: "md" },
                { label: "Large", value: "lg" }, { label: "Extra large", value: "xl" },
            ] },
        { key: "lightbox", label: "Open in lightbox", type: "boolean", group: "behavior", default: true },
    ],
    source: "builtin",
});
registry_1.blockRegistry.register({
    type: "video",
    version: 1,
    label: "Video",
    description: "Uploaded video file or an allow-listed embed (YouTube/Vimeo).",
    category: "media",
    icon: "video",
    tags: ["media", "video"],
    container: false,
    schema: zod_1.z
        .object({
        provider: zod_1.z.enum(["upload", "youtube", "vimeo"]).default("upload"),
        mediaId: zod_1.z.string().max(64).optional(),
        src: zod_1.z.string().max(2048).optional(),
        title: zod_1.z.string().max(200).optional(),
        posterMediaId: zod_1.z.string().max(64).optional(),
        autoplay: zod_1.z.boolean().default(false),
        muted: zod_1.z.boolean().default(true),
        loop: zod_1.z.boolean().default(false),
        controls: zod_1.z.boolean().default(true),
        ratio: zod_1.z.enum(["16:9", "4:3", "1:1", "9:16"]).default("16:9"),
        radius: zod_1.z.enum(["none", "sm", "md", "lg", "xl"]).default("lg"),
    })
        .strict()
        .superRefine((value, ctx) => {
        if (value.provider === "upload" && !value.mediaId && !value.src) {
            ctx.addIssue({ code: zod_1.z.ZodIssueCode.custom, message: "Pick a video from the media library", path: ["mediaId"] });
        }
        if (value.provider !== "upload") {
            const allowed = value.provider === "youtube" ? ["youtube.com", "youtu.be", "youtube-nocookie.com"] : ["vimeo.com", "player.vimeo.com"];
            if (value.src) {
                try {
                    const url = new URL(value.src);
                    if (!allowed.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`))) {
                        ctx.addIssue({ code: zod_1.z.ZodIssueCode.custom, message: `Only ${allowed.join(", ")} embeds are allowed`, path: ["src"] });
                    }
                }
                catch {
                    ctx.addIssue({ code: zod_1.z.ZodIssueCode.custom, message: "Enter a valid embed URL", path: ["src"] });
                }
            }
        }
    }),
    defaults: { provider: "upload", autoplay: false, muted: true, loop: false, controls: true, ratio: "16:9", radius: "lg" },
    props: [
        { key: "provider", label: "Source", type: "select", group: "content", default: "upload", options: [
                { label: "Uploaded file", value: "upload" }, { label: "YouTube", value: "youtube" }, { label: "Vimeo", value: "vimeo" },
            ] },
        { key: "mediaId", label: "Video file", type: "media", group: "content" },
        { key: "src", label: "Embed URL", type: "url", group: "content" },
        { key: "posterMediaId", label: "Poster image", type: "media", group: "content" },
        { key: "autoplay", label: "Autoplay", type: "boolean", group: "behavior", default: false },
        { key: "muted", label: "Muted", type: "boolean", group: "behavior", default: true },
        { key: "loop", label: "Loop", type: "boolean", group: "behavior", default: false },
        { key: "controls", label: "Show controls", type: "boolean", group: "behavior", default: true },
        { key: "ratio", label: "Aspect ratio", type: "select", group: "style", default: "16:9", options: [
                { label: "16:9", value: "16:9" }, { label: "4:3", value: "4:3" }, { label: "1:1", value: "1:1" }, { label: "9:16", value: "9:16" },
            ] },
    ],
    source: "builtin",
});
registry_1.blockRegistry.register({
    type: "hero",
    version: 1,
    label: "Hero",
    description: "Above-the-fold banner with heading, copy, buttons and background media.",
    category: "media",
    icon: "sparkles",
    tags: ["media", "hero", "landing"],
    container: false,
    schema: zod_1.z
        .object({
        heading: text_1.inlineSchema,
        subheading: zod_1.z.array(text_1.inlineSchema).max(4).default([]),
        eyebrow: zod_1.z.string().max(120).optional(),
        mediaId: zod_1.z.string().max(64).optional(),
        src: zod_1.z.string().max(2048).optional(),
        background: zod_1.z.enum(["none", "image", "gradient", "mesh", "video"]).default("gradient"),
        height: zod_1.z.enum(["sm", "md", "lg", "screen"]).default("md"),
        align: zod_1.z.enum(["left", "center"]).default("center"),
        buttons: zod_1.z
            .array(zod_1.z
            .object({
            label: zod_1.z.string().min(1).max(60),
            href: zod_1.z.string().max(2048),
            style: zod_1.z.enum(["primary", "secondary", "ghost", "outline"]).default("primary"),
            icon: zod_1.z.string().max(60).optional(),
            newTab: zod_1.z.boolean().default(false),
        })
            .strict())
            .max(3)
            .default([]),
        socialProof: zod_1.z.string().max(160).optional(),
        overlay: zod_1.z.number().min(0).max(1).default(0.2),
    })
        .strict(),
    defaults: {
        heading: { text: "Build your site visually" },
        subheading: [{ text: "Launch a production-ready website in minutes - no code, no compromises." }],
        background: "gradient",
        height: "md",
        align: "center",
        buttons: [{ label: "Get started", href: "/register", style: "primary" }],
        overlay: 0.2,
    },
    props: [
        { key: "heading.text", label: "Heading", type: "text", group: "content", default: "Build your site visually" },
        { key: "subheading", label: "Subheading lines", type: "repeater", group: "content", maxItems: 4, itemFields: [
                { key: "text", label: "Line", type: "textarea", group: "content" },
            ] },
        { key: "eyebrow", label: "Eyebrow", type: "text", group: "content" },
        { key: "mediaId", label: "Background image", type: "media", group: "content" },
        { key: "background", label: "Background", type: "select", group: "style", default: "gradient", options: [
                { label: "None", value: "none" }, { label: "Image", value: "image" }, { label: "Gradient", value: "gradient" },
                { label: "Mesh", value: "mesh" }, { label: "Video", value: "video" },
            ] },
        { key: "height", label: "Height", type: "select", group: "style", default: "md", options: [
                { label: "Small", value: "sm" }, { label: "Medium", value: "md" }, { label: "Large", value: "lg" }, { label: "Full screen", value: "screen" },
            ] },
        { key: "align", label: "Alignment", type: "select", group: "style", default: "center", options: [
                { label: "Left", value: "left" }, { label: "Center", value: "center" },
            ] },
        { key: "buttons", label: "Buttons", type: "repeater", group: "content", maxItems: 3, itemFields: [
                { key: "label", label: "Label", type: "text", group: "content" },
                { key: "href", label: "Link", type: "url", group: "content" },
                { key: "style", label: "Style", type: "select", group: "style", options: [
                        { label: "Primary", value: "primary" }, { label: "Secondary", value: "secondary" },
                        { label: "Ghost", value: "ghost" }, { label: "Outline", value: "outline" },
                    ] },
            ] },
        { key: "socialProof", label: "Social proof line", type: "text", group: "content" },
        { key: "overlay", label: "Overlay strength", type: "number", group: "style", default: 0.2, min: 0, max: 1, step: 0.05 },
    ],
    source: "builtin",
});
registry_1.blockRegistry.register({
    type: "logo-cloud",
    version: 1,
    label: "Logo cloud",
    description: "Row of customer or partner logos.",
    category: "media",
    icon: "building-2",
    tags: ["media", "trust"],
    container: false,
    schema: zod_1.z
        .object({
        logos: zod_1.z.array(zod_1.z.object({ mediaId: zod_1.z.string().max(64).optional(), src: zod_1.z.string().max(2048).optional(), name: zod_1.z.string().max(120), href: zod_1.z.string().max(2048).optional() }).strict()).min(1).max(24),
        columns: zod_1.z.number().int().min(2).max(8).default(4),
        grayscale: zod_1.z.boolean().default(true),
        heading: zod_1.z.string().max(160).optional(),
    })
        .strict(),
    defaults: { logos: [], columns: 4, grayscale: true },
    props: [
        { key: "heading", label: "Heading", type: "text", group: "content" },
        { key: "logos", label: "Logos", type: "repeater", group: "content", maxItems: 24, itemFields: [
                { key: "name", label: "Name", type: "text", group: "content" },
                { key: "mediaId", label: "Logo", type: "media", group: "content" },
                { key: "href", label: "Link", type: "url", group: "content" },
            ] },
        { key: "columns", label: "Columns", type: "number", group: "style", default: 4, min: 2, max: 8 },
        { key: "grayscale", label: "Grayscale", type: "boolean", group: "style", default: true },
    ],
    source: "builtin",
});
//# sourceMappingURL=media.js.map