"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const zod_1 = require("zod");
const registry_1 = require("../registry");
registry_1.blockRegistry.register({
    type: "form",
    version: 1,
    label: "Form",
    description: "Render a form built in the Forms tab (validation + spam protection applied server-side).",
    category: "forms",
    icon: "file-text",
    tags: ["forms", "contact", "leads"],
    container: false,
    schema: zod_1.z
        .object({
        formId: zod_1.z.string().max(64),
        layout: zod_1.z.enum(["stacked", "two-column"]).default("stacked"),
        submitLabel: zod_1.z.string().max(40).optional(),
        successMessage: zod_1.z.string().max(300).optional(),
        showLabels: zod_1.z.boolean().default(true),
    })
        .strict(),
    defaults: { formId: "", layout: "stacked", showLabels: true },
    props: [
        { key: "formId", label: "Form", type: "form", group: "data" },
        { key: "layout", label: "Layout", type: "select", group: "style", default: "stacked", options: [
                { label: "Stacked", value: "stacked" }, { label: "Two columns", value: "two-column" },
            ] },
        { key: "submitLabel", label: "Submit label", type: "text", group: "content" },
        { key: "successMessage", label: "Success message", type: "text", group: "content" },
        { key: "showLabels", label: "Show labels", type: "boolean", group: "style", default: true },
    ],
    source: "builtin",
});
registry_1.blockRegistry.register({
    type: "newsletter",
    version: 1,
    label: "Newsletter",
    description: "Inline email capture wired to a Forms collection.",
    category: "forms",
    icon: "mail-plus",
    tags: ["forms", "email", "growth"],
    container: false,
    schema: zod_1.z
        .object({
        heading: zod_1.z.string().max(160).optional(),
        description: zod_1.z.string().max(300).optional(),
        buttonLabel: zod_1.z.string().max(40).default("Subscribe"),
        placeholder: zod_1.z.string().max(60).default("you@company.com"),
        consentLabel: zod_1.z.string().max(200).optional(),
        layout: zod_1.z.enum(["inline", "stacked"]).default("inline"),
    })
        .strict(),
    defaults: { buttonLabel: "Subscribe", placeholder: "you@company.com", layout: "inline" },
    props: [
        { key: "heading", label: "Heading", type: "text", group: "content" },
        { key: "description", label: "Description", type: "textarea", group: "content" },
        { key: "buttonLabel", label: "Button label", type: "text", group: "content", default: "Subscribe" },
        { key: "placeholder", label: "Placeholder", type: "text", group: "content", default: "you@company.com" },
        { key: "consentLabel", label: "Consent text", type: "text", group: "content" },
        { key: "layout", label: "Layout", type: "select", group: "style", default: "inline", options: [
                { label: "Inline", value: "inline" }, { label: "Stacked", value: "stacked" },
            ] },
    ],
    source: "builtin",
});
registry_1.blockRegistry.register({
    type: "cta-button",
    version: 1,
    label: "Button / CTA",
    description: "Standalone call-to-action with icon and analytics event.",
    category: "forms",
    icon: "mouse-pointer-click",
    tags: ["cta", "button"],
    container: false,
    schema: zod_1.z
        .object({
        label: zod_1.z.string().min(1).max(60),
        href: zod_1.z.string().max(2048).default("#"),
        variant: zod_1.z.enum(["primary", "secondary", "outline", "ghost", "link"]).default("primary"),
        size: zod_1.z.enum(["sm", "md", "lg"]).default("md"),
        icon: zod_1.z.string().max(60).optional(),
        iconPosition: zod_1.z.enum(["left", "right"]).default("right"),
        fullWidth: zod_1.z.boolean().default(false),
        newTab: zod_1.z.boolean().default(false),
        analyticsEvent: zod_1.z.string().max(60).optional(),
        align: zod_1.z.enum(["left", "center", "right"]).default("left"),
    })
        .strict(),
    defaults: { label: "Get started", href: "/register", variant: "primary", size: "md", iconPosition: "right", fullWidth: false, newTab: false, align: "left" },
    props: [
        { key: "label", label: "Label", type: "text", group: "content", default: "Get started" },
        { key: "href", label: "Link", type: "url", group: "content", default: "/register" },
        { key: "variant", label: "Style", type: "select", group: "style", default: "primary", options: [
                { label: "Primary", value: "primary" }, { label: "Secondary", value: "secondary" },
                { label: "Outline", value: "outline" }, { label: "Ghost", value: "ghost" }, { label: "Link", value: "link" },
            ] },
        { key: "size", label: "Size", type: "select", group: "style", default: "md", options: [
                { label: "Small", value: "sm" }, { label: "Medium", value: "md" }, { label: "Large", value: "lg" },
            ] },
        { key: "icon", label: "Icon", type: "icon", group: "style" },
        { key: "iconPosition", label: "Icon position", type: "select", group: "style", default: "right", options: [
                { label: "Left", value: "left" }, { label: "Right", value: "right" },
            ] },
        { key: "fullWidth", label: "Full width", type: "boolean", group: "style", default: false },
        { key: "newTab", label: "Open in new tab", type: "boolean", group: "behavior", default: false },
        { key: "analyticsEvent", label: "Analytics event", type: "text", group: "behavior" },
        { key: "align", label: "Alignment", type: "select", group: "style", default: "left", options: [
                { label: "Left", value: "left" }, { label: "Center", value: "center" }, { label: "Right", value: "right" },
            ] },
    ],
    source: "builtin",
});
registry_1.blockRegistry.register({
    type: "contact-card",
    version: 1,
    label: "Contact card",
    description: "Address, email, phone and hours with optional map link.",
    category: "forms",
    icon: "map-pin",
    tags: ["forms", "contact"],
    container: false,
    schema: zod_1.z
        .object({
        lines: zod_1.z.array(zod_1.z.object({ icon: zod_1.z.string().max(60).optional(), label: zod_1.z.string().max(60).optional(), value: zod_1.z.string().max(300), href: zod_1.z.string().max(2048).optional() }).strict()).max(8),
        heading: zod_1.z.string().max(80).optional(),
        mapEmbedUrl: zod_1.z.string().max(2048).optional(),
    })
        .strict(),
    defaults: { lines: [{ icon: "mail", label: "Email", value: "hello@example.com", href: "mailto:hello@example.com" }] },
    props: [
        { key: "heading", label: "Heading", type: "text", group: "content" },
        { key: "lines", label: "Contact lines", type: "repeater", group: "content", maxItems: 8, itemFields: [
                { key: "icon", label: "Icon", type: "icon", group: "style" },
                { key: "label", label: "Label", type: "text", group: "content" },
                { key: "value", label: "Value", type: "text", group: "content" },
                { key: "href", label: "Link", type: "url", group: "content" },
            ] },
    ],
    source: "builtin",
});
//# sourceMappingURL=forms.js.map