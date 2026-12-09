"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.sectionProps = void 0;
const zod_1 = require("zod");
const validation_1 = require("@yourcms/validation");
const registry_1 = require("../registry");
const containerFields = [
    { key: "container", label: "Container", type: "select", group: "style", default: "boxed", options: [
            { label: "Boxed (max width)", value: "boxed" },
            { label: "Full width", value: "full" },
            { label: "Narrow", value: "narrow" },
        ] },
    { key: "gap", label: "Gap", type: "text", group: "style", default: "md", options: [
            { label: "None", value: "none" },
            { label: "Small", value: "sm" },
            { label: "Medium", value: "md" },
            { label: "Large", value: "lg" },
            { label: "Extra large", value: "xl" },
        ] },
    { key: "paddingY", label: "Vertical padding", type: "select", group: "style", default: "lg", options: [
            { label: "None", value: "none" },
            { label: "Small", value: "sm" },
            { label: "Medium", value: "md" },
            { label: "Large", value: "lg" },
            { label: "Extra large", value: "xl" },
        ] },
    { key: "background", label: "Background", type: "select", group: "style", default: "none", options: [
            { label: "Theme default", value: "none" },
            { label: "Surface", value: "surface" },
            { label: "Muted surface", value: "muted" },
            { label: "Primary", value: "primary" },
            { label: "Accent", value: "accent" },
            { label: "Gradient", value: "gradient" },
        ] },
    { key: "customBackgroundColor", label: "Custom background color", type: "color", group: "style" },
    { key: "divider", label: "Show divider", type: "boolean", group: "style", default: false },
];
const gapEnum = zod_1.z.enum(["none", "sm", "md", "lg", "xl"]);
const containerEnum = zod_1.z.enum(["boxed", "full", "narrow"]);
const backgroundEnum = zod_1.z.enum(["none", "surface", "muted", "primary", "accent", "gradient", "custom"]);
exports.sectionProps = zod_1.z.object({
    container: containerEnum.default("boxed"),
    gap: gapEnum.default("md"),
    paddingY: zod_1.z.enum(["none", "sm", "md", "lg", "xl"]).default("lg"),
    background: backgroundEnum.default("none"),
    customBackgroundColor: validation_1.zHexOrTokenColor.optional(),
    divider: zod_1.z.boolean().default(false),
    columns: zod_1.z.enum(["auto", "1", "2", "3", "4", "6", "12"]).default("auto"),
    reverseOnMobile: zod_1.z.boolean().default(false),
}).strict();
registry_1.blockRegistry.register({
    type: "section",
    version: 1,
    label: "Section",
    description: "Full-width band that groups content into a row, column or grid.",
    category: "layout",
    icon: "layout-panel-top",
    tags: ["layout", "container", "grid"],
    container: true,
    schema: exports.sectionProps,
    defaults: { ...(0, registry_1.buildDefaults)(containerFields), columns: "auto" },
    props: [
        ...containerFields,
        { key: "columns", label: "Columns", type: "select", group: "style", default: "auto", options: [
                { label: "Auto", value: "auto" }, { label: "1", value: "1" }, { label: "2", value: "2" },
                { label: "3", value: "3" }, { label: "4", value: "4" }, { label: "6", value: "6" }, { label: "12", value: "12" },
            ] },
        { key: "reverseOnMobile", label: "Reverse order on mobile", type: "boolean", group: "style", default: false },
    ],
    source: "builtin",
});
registry_1.blockRegistry.register({
    type: "container",
    version: 1,
    label: "Container",
    description: "Nested group with its own alignment and spacing.",
    category: "layout",
    icon: "square",
    tags: ["layout", "container"],
    container: true,
    schema: zod_1.z.object({
        align: zod_1.z.enum(["start", "center", "end", "stretch"]).default("stretch"),
        direction: zod_1.z.enum(["row", "column"]).default("column"),
        gap: gapEnum.default("md"),
    }).strict(),
    defaults: { align: "stretch", direction: "column", gap: "md" },
    props: [
        { key: "direction", label: "Direction", type: "select", group: "style", default: "column", options: [
                { label: "Vertical", value: "column" }, { label: "Horizontal", value: "row" },
            ] },
        { key: "align", label: "Alignment", type: "select", group: "style", default: "stretch", options: [
                { label: "Start", value: "start" }, { label: "Center", value: "center" },
                { label: "End", value: "end" }, { label: "Stretch", value: "stretch" },
            ] },
        { key: "gap", label: "Gap", type: "select", group: "style", default: "md", options: [
                { label: "None", value: "none" }, { label: "Small", value: "sm" }, { label: "Medium", value: "md" },
                { label: "Large", value: "lg" }, { label: "Extra large", value: "xl" },
            ] },
    ],
    source: "builtin",
});
registry_1.blockRegistry.register({
    type: "grid",
    version: 1,
    label: "Grid",
    description: "Responsive CSS grid with configurable columns and density.",
    category: "layout",
    icon: "layout-grid",
    tags: ["layout", "grid", "cards"],
    container: true,
    schema: zod_1.z.object({
        columns: zod_1.z.object({
            base: zod_1.z.number().int().min(1).max(12).default(1),
            tablet: zod_1.z.number().int().min(1).max(12).default(2),
            mobile: zod_1.z.number().int().min(1).max(12).default(1),
        }).strict().default({ base: 3, tablet: 2, mobile: 1 }),
        gap: gapEnum.default("md"),
        gridAutoFit: zod_1.z.boolean().default(false),
    }).strict(),
    defaults: { columns: { base: 3, tablet: 2, mobile: 1 }, gap: "md", gridAutoFit: false },
    props: [
        { key: "columns.base", label: "Columns (desktop)", type: "number", group: "style", default: 3, min: 1, max: 12 },
        { key: "columns.tablet", label: "Columns (tablet)", type: "number", group: "style", default: 2, min: 1, max: 12 },
        { key: "columns.mobile", label: "Columns (mobile)", type: "number", group: "style", default: 1, min: 1, max: 12 },
        { key: "gap", label: "Gap", type: "select", group: "style", default: "md", options: [
                { label: "None", value: "none" }, { label: "Small", value: "sm" }, { label: "Medium", value: "md" },
                { label: "Large", value: "lg" }, { label: "Extra large", value: "xl" },
            ] },
        { key: "gridAutoFit", label: "Auto-fit columns", type: "boolean", group: "style", default: false },
    ],
    source: "builtin",
});
registry_1.blockRegistry.register({
    type: "columns",
    version: 1,
    label: "Columns",
    description: "Two or three column split with independent alignment.",
    category: "layout",
    icon: "columns-3",
    tags: ["layout", "columns"],
    container: true,
    schema: zod_1.z.object({
        count: zod_1.z.number().int().min(1).max(4).default(2),
        ratio: zod_1.z.enum(["equal", "sidebar-left", "sidebar-right", "wide-left", "wide-right"]).default("equal"),
        gap: gapEnum.default("lg"),
        align: zod_1.z.enum(["top", "center", "bottom"]).default("top"),
    }).strict(),
    defaults: { count: 2, ratio: "equal", gap: "lg", align: "top" },
    props: [
        { key: "count", label: "Columns", type: "number", group: "style", default: 2, min: 1, max: 4 },
        { key: "ratio", label: "Ratio", type: "select", group: "style", default: "equal", options: [
                { label: "Equal", value: "equal" },
                { label: "Sidebar left", value: "sidebar-left" },
                { label: "Sidebar right", value: "sidebar-right" },
                { label: "Wide left", value: "wide-left" },
                { label: "Wide right", value: "wide-right" },
            ] },
        { key: "gap", label: "Gap", type: "select", group: "style", default: "lg", options: [
                { label: "None", value: "none" }, { label: "Small", value: "sm" }, { label: "Medium", value: "md" },
                { label: "Large", value: "lg" }, { label: "Extra large", value: "xl" },
            ] },
        { key: "align", label: "Vertical alignment", type: "select", group: "style", default: "top", options: [
                { label: "Top", value: "top" }, { label: "Center", value: "center" }, { label: "Bottom", value: "bottom" },
            ] },
    ],
    source: "builtin",
});
registry_1.blockRegistry.register({
    type: "spacer",
    version: 1,
    label: "Spacer",
    description: "Vertical white space between blocks.",
    category: "layout",
    icon: "move-vertical",
    tags: ["layout", "spacing"],
    container: false,
    schema: zod_1.z.object({
        height: validation_1.zCssLength.default("3rem"),
        showOnMobile: zod_1.z.boolean().default(true),
    }).strict(),
    defaults: { height: "3rem", showOnMobile: true },
    props: [
        { key: "height", label: "Height", type: "text", group: "style", default: "3rem", placeholder: "e.g. 4rem" },
        { key: "showOnMobile", label: "Show on mobile", type: "boolean", group: "style", default: true },
    ],
    source: "builtin",
});
registry_1.blockRegistry.register({
    type: "divider",
    version: 1,
    label: "Divider",
    description: "Horizontal rule with optional label.",
    category: "layout",
    icon: "minus",
    tags: ["layout"],
    container: false,
    schema: zod_1.z.object({
        style: zod_1.z.enum(["solid", "dashed", "dotted", "gradient"]).default("solid"),
        color: validation_1.zHexOrTokenColor.optional(),
        thickness: validation_1.zCssLength.default("1px"),
        spacing: validation_1.zCssSpacing.default("2rem"),
        label: zod_1.z.string().max(80).optional(),
    }).strict(),
    defaults: { style: "solid", thickness: "1px", spacing: "2rem" },
    props: [
        { key: "style", label: "Style", type: "select", group: "style", default: "solid", options: [
                { label: "Solid", value: "solid" }, { label: "Dashed", value: "dashed" },
                { label: "Dotted", value: "dotted" }, { label: "Gradient", value: "gradient" },
            ] },
        { key: "color", label: "Color", type: "color", group: "style" },
        { key: "thickness", label: "Thickness", type: "text", group: "style", default: "1px" },
        { key: "spacing", label: "Spacing", type: "text", group: "style", default: "2rem" },
        { key: "label", label: "Label", type: "text", group: "content" },
    ],
    source: "builtin",
});
registry_1.blockRegistry.register({
    type: "card",
    version: 1,
    label: "Card",
    description: "Surface panel with padding, radius, shadow and optional link.",
    category: "layout",
    icon: "square-stack",
    tags: ["layout", "surface"],
    container: true,
    schema: zod_1.z.object({
        padding: zod_1.z.enum(["none", "sm", "md", "lg", "xl"]).default("md"),
        radius: zod_1.z.enum(["none", "sm", "md", "lg", "xl", "full"]).default("lg"),
        shadow: zod_1.z.enum(["none", "sm", "md", "lg"]).default("sm"),
        border: zod_1.z.boolean().default(true),
        background: zod_1.z.enum(["surface", "muted", "primary", "accent", "gradient", "glass"]).default("surface"),
        href: zod_1.z.string().max(2048).optional(),
        align: zod_1.z.enum(["start", "center", "end"]).default("start"),
    }).strict(),
    defaults: { padding: "md", radius: "lg", shadow: "sm", border: true, background: "surface", align: "start" },
    props: [
        { key: "padding", label: "Padding", type: "select", group: "style", default: "md", options: [
                { label: "None", value: "none" }, { label: "Small", value: "sm" }, { label: "Medium", value: "md" },
                { label: "Large", value: "lg" }, { label: "Extra large", value: "xl" },
            ] },
        { key: "radius", label: "Corner radius", type: "select", group: "style", default: "lg", options: [
                { label: "None", value: "none" }, { label: "Small", value: "sm" }, { label: "Medium", value: "md" },
                { label: "Large", value: "lg" }, { label: "Extra large", value: "xl" }, { label: "Pill", value: "full" },
            ] },
        { key: "shadow", label: "Shadow", type: "select", group: "style", default: "sm", options: [
                { label: "None", value: "none" }, { label: "Small", value: "sm" }, { label: "Medium", value: "md" },
                { label: "Large", value: "lg" },
            ] },
        { key: "border", label: "Show border", type: "boolean", group: "style", default: true },
        { key: "background", label: "Background", type: "select", group: "style", default: "surface", options: [
                { label: "Surface", value: "surface" }, { label: "Muted", value: "muted" },
                { label: "Primary", value: "primary" }, { label: "Accent", value: "accent" },
                { label: "Gradient", value: "gradient" }, { label: "Glass", value: "glass" },
            ] },
        { key: "href", label: "Link", type: "url", group: "behavior" },
        { key: "align", label: "Alignment", type: "select", group: "style", default: "start", options: [
                { label: "Start", value: "start" }, { label: "Center", value: "center" }, { label: "End", value: "end" },
            ] },
    ],
    source: "builtin",
});
//# sourceMappingURL=layout.js.map