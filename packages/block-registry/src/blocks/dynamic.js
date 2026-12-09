"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const zod_1 = require("zod");
const registry_1 = require("../registry");
const collectionId = zod_1.z.string().max(64);
const pageSize = zod_1.z.number().int().min(1).max(48).default(6);
registry_1.blockRegistry.register({
    type: "collection-list",
    version: 1,
    label: "Collection list",
    description: "Query a collection and render entries as cards or a list.",
    category: "dynamic",
    icon: "database",
    tags: ["dynamic", "collection", "cms"],
    container: false,
    schema: zod_1.z
        .object({
        collectionId,
        layout: zod_1.z.enum(["cards", "list", "masonry", "rows"]).default("cards"),
        pageSize,
        columns: zod_1.z.number().int().min(1).max(4).default(3),
        showImage: zod_1.z.boolean().default(true),
        showExcerpt: zod_1.z.boolean().default(true),
        showDate: zod_1.z.boolean().default(true),
        filterField: zod_1.z.string().max(60).optional(),
        filterValue: zod_1.z.string().max(120).optional(),
        orderBy: zod_1.z.enum(["published-desc", "published-asc", "title-asc", "manual"]).default("published-desc"),
        pagination: zod_1.z.enum(["none", "load-more", "numbered"]).default("none"),
        emptyMessage: zod_1.z.string().max(200).default("Nothing published yet."),
    })
        .strict(),
    defaults: { collectionId: "", layout: "cards", pageSize: 6, columns: 3, showImage: true, showExcerpt: true, showDate: true, orderBy: "published-desc", pagination: "none", emptyMessage: "Nothing published yet." },
    props: [
        { key: "collectionId", label: "Collection", type: "collection", group: "data" },
        { key: "layout", label: "Layout", type: "select", group: "style", default: "cards", options: [
                { label: "Cards", value: "cards" }, { label: "List", value: "list" },
                { label: "Masonry", value: "masonry" }, { label: "Rows", value: "rows" },
            ] },
        { key: "columns", label: "Columns", type: "number", group: "style", default: 3, min: 1, max: 4 },
        { key: "pageSize", label: "Items per page", type: "number", group: "data", default: 6, min: 1, max: 48 },
        { key: "showImage", label: "Show image", type: "boolean", group: "style", default: true },
        { key: "showExcerpt", label: "Show excerpt", type: "boolean", group: "style", default: true },
        { key: "showDate", label: "Show date", type: "boolean", group: "style", default: true },
        { key: "filterField", label: "Filter field", type: "text", group: "data" },
        { key: "filterValue", label: "Filter value", type: "text", group: "data" },
        { key: "orderBy", label: "Order", type: "select", group: "data", default: "published-desc", options: [
                { label: "Newest first", value: "published-desc" }, { label: "Oldest first", value: "published-asc" },
                { label: "Title A-Z", value: "title-asc" }, { label: "Manual", value: "manual" },
            ] },
        { key: "pagination", label: "Pagination", type: "select", group: "behavior", default: "none", options: [
                { label: "None", value: "none" }, { label: "Load more", value: "load-more" }, { label: "Numbered", value: "numbered" },
            ] },
    ],
    source: "builtin",
});
registry_1.blockRegistry.register({
    type: "collection-entry",
    version: 1,
    label: "Collection entry",
    description: "Detail block for the entry bound by the page (blog post, product...).",
    category: "dynamic",
    icon: "file-text",
    tags: ["dynamic", "detail", "cms"],
    container: false,
    schema: zod_1.z
        .object({
        showImage: zod_1.z.boolean().default(true),
        showMeta: zod_1.z.boolean().default(true),
        showBody: zod_1.z.boolean().default(true),
        align: zod_1.z.enum(["left", "center"]).default("left"),
    })
        .strict(),
    defaults: { showImage: true, showMeta: true, showBody: true, align: "left" },
    props: [
        { key: "showImage", label: "Show cover image", type: "boolean", group: "style", default: true },
        { key: "showMeta", label: "Show author and date", type: "boolean", group: "style", default: true },
        { key: "showBody", label: "Show body", type: "boolean", group: "style", default: true },
        { key: "align", label: "Alignment", type: "select", group: "style", default: "left", options: [
                { label: "Left", value: "left" }, { label: "Center", value: "center" },
            ] },
    ],
    source: "builtin",
});
registry_1.blockRegistry.register({
    type: "pricing-table",
    version: 1,
    label: "Pricing table",
    description: "Plan comparison cards with feature checklist and CTA.",
    category: "dynamic",
    icon: "credit-card",
    tags: ["dynamic", "pricing", "billing"],
    container: false,
    schema: zod_1.z
        .object({
        plans: zod_1.z
            .array(zod_1.z
            .object({
            name: zod_1.z.string().min(1).max(60),
            price: zod_1.z.string().max(40),
            period: zod_1.z.string().max(30).default("/month"),
            description: zod_1.z.string().max(240).optional(),
            features: zod_1.z.array(zod_1.z.string().max(160)).max(20).default([]),
            ctaLabel: zod_1.z.string().max(40).default("Choose plan"),
            ctaHref: zod_1.z.string().max(2048).default("/register"),
            highlight: zod_1.z.boolean().default(false),
        })
            .strict())
            .min(1)
            .max(4),
        billingToggle: zod_1.z.boolean().default(false),
    })
        .strict(),
    defaults: {
        plans: [
            { name: "Starter", price: "$0", period: "/month", features: ["1 website", "Community support"], ctaLabel: "Start free", ctaHref: "/register", highlight: false },
            { name: "Growth", price: "$29", period: "/month", features: ["10 websites", "Custom domains", "Email support"], ctaLabel: "Start trial", ctaHref: "/register", highlight: true },
        ],
        billingToggle: false,
    },
    props: [
        { key: "plans", label: "Plans", type: "repeater", group: "content", maxItems: 4, itemFields: [
                { key: "name", label: "Name", type: "text", group: "content" },
                { key: "price", label: "Price", type: "text", group: "content" },
                { key: "period", label: "Period", type: "text", group: "content" },
                { key: "highlight", label: "Highlight", type: "boolean", group: "style" },
            ] },
        { key: "billingToggle", label: "Monthly / yearly toggle", type: "boolean", group: "behavior", default: false },
    ],
    source: "builtin",
});
registry_1.blockRegistry.register({
    type: "stats",
    version: 1,
    label: "Stats",
    description: "Animated metric counters (GSAP) for social proof.",
    category: "dynamic",
    icon: "trending-up",
    tags: ["dynamic", "stats", "animation"],
    container: false,
    schema: zod_1.z
        .object({
        items: zod_1.z.array(zod_1.z.object({ value: zod_1.z.string().max(20), label: zod_1.z.string().max(80), prefix: zod_1.z.string().max(10).optional(), suffix: zod_1.z.string().max(10).optional() }).strict()).min(1).max(6),
        columns: zod_1.z.number().int().min(1).max(4).default(3),
        animate: zod_1.z.boolean().default(true),
    })
        .strict(),
    defaults: { items: [{ value: "98", suffix: "%", label: "Customer satisfaction" }], columns: 3, animate: true },
    props: [
        { key: "items", label: "Metrics", type: "repeater", group: "content", maxItems: 6, itemFields: [
                { key: "value", label: "Value", type: "text", group: "content" },
                { key: "label", label: "Label", type: "text", group: "content" },
                { key: "suffix", label: "Suffix", type: "text", group: "content" },
            ] },
        { key: "columns", label: "Columns", type: "number", group: "style", default: 3, min: 1, max: 4 },
        { key: "animate", label: "Animate counters", type: "boolean", group: "behavior", default: true },
    ],
    source: "builtin",
});
registry_1.blockRegistry.register({
    type: "faq",
    version: 1,
    label: "FAQ",
    description: "Accordion of questions, schema.org FAQPage ready.",
    category: "dynamic",
    icon: "circle-help",
    tags: ["dynamic", "faq", "seo"],
    container: false,
    schema: zod_1.z
        .object({
        items: zod_1.z.array(zod_1.z.object({ question: zod_1.z.string().min(1).max(300), answer: zod_1.z.string().min(1).max(4000) }).strict()).min(1).max(30),
        openFirst: zod_1.z.boolean().default(true),
        layout: zod_1.z.enum(["single", "two-column"]).default("single"),
    })
        .strict(),
    defaults: { items: [{ question: "How do I get started?", answer: "Create an account, pick a theme and publish." }], openFirst: true, layout: "single" },
    props: [
        { key: "items", label: "Questions", type: "repeater", group: "content", maxItems: 30, itemFields: [
                { key: "question", label: "Question", type: "text", group: "content" },
                { key: "answer", label: "Answer", type: "textarea", group: "content" },
            ] },
        { key: "openFirst", label: "Open first item", type: "boolean", group: "behavior", default: true },
        { key: "layout", label: "Layout", type: "select", group: "style", default: "single", options: [
                { label: "Single column", value: "single" }, { label: "Two columns", value: "two-column" },
            ] },
    ],
    source: "builtin",
});
registry_1.blockRegistry.register({
    type: "testimonials",
    version: 1,
    label: "Testimonials",
    description: "Customer quotes carousel or grid.",
    category: "dynamic",
    icon: "message-square-quote",
    tags: ["dynamic", "testimonials"],
    container: false,
    schema: zod_1.z
        .object({
        items: zod_1.z.array(zod_1.z.object({ quote: zod_1.z.string().min(1).max(1200), name: zod_1.z.string().max(120), role: zod_1.z.string().max(120).optional(), avatarMediaId: zod_1.z.string().max(64).optional(), rating: zod_1.z.number().min(1).max(5).optional() }).strict()).min(1).max(18),
        layout: zod_1.z.enum(["grid", "carousel", "masonry"]).default("grid"),
        columns: zod_1.z.number().int().min(1).max(4).default(3),
    })
        .strict(),
    defaults: { items: [], layout: "grid", columns: 3 },
    props: [
        { key: "items", label: "Testimonials", type: "repeater", group: "content", maxItems: 18, itemFields: [
                { key: "quote", label: "Quote", type: "textarea", group: "content" },
                { key: "name", label: "Name", type: "text", group: "content" },
                { key: "role", label: "Role", type: "text", group: "content" },
            ] },
        { key: "layout", label: "Layout", type: "select", group: "style", default: "grid", options: [
                { label: "Grid", value: "grid" }, { label: "Carousel", value: "carousel" }, { label: "Masonry", value: "masonry" },
            ] },
        { key: "columns", label: "Columns", type: "number", group: "style", default: 3, min: 1, max: 4 },
    ],
    source: "builtin",
});
registry_1.blockRegistry.register({
    type: "team",
    version: 1,
    label: "Team",
    description: "People grid with photos, roles and socials.",
    category: "dynamic",
    icon: "users",
    tags: ["dynamic", "team", "about"],
    container: false,
    schema: zod_1.z
        .object({
        members: zod_1.z.array(zod_1.z.object({ name: zod_1.z.string().min(1).max(120), role: zod_1.z.string().max(120).optional(), bio: zod_1.z.string().max(600).optional(), photoMediaId: zod_1.z.string().max(64).optional(), linkedin: zod_1.z.string().max(2048).optional() }).strict()).min(1).max(24),
        columns: zod_1.z.number().int().min(1).max(4).default(4),
        style: zod_1.z.enum(["cards", "minimal", "circles"]).default("cards"),
    })
        .strict(),
    defaults: { members: [], columns: 4, style: "cards" },
    props: [
        { key: "members", label: "Members", type: "repeater", group: "content", maxItems: 24, itemFields: [
                { key: "name", label: "Name", type: "text", group: "content" },
                { key: "role", label: "Role", type: "text", group: "content" },
                { key: "photoMediaId", label: "Photo", type: "media", group: "content" },
            ] },
        { key: "columns", label: "Columns", type: "number", group: "style", default: 4, min: 1, max: 4 },
    ],
    source: "builtin",
});
registry_1.blockRegistry.register({
    type: "feature-grid",
    version: 1,
    label: "Feature grid",
    description: "Icon + title + description cards in a responsive grid.",
    category: "dynamic",
    icon: "layout-dashboard",
    tags: ["dynamic", "features", "landing"],
    container: false,
    schema: zod_1.z
        .object({
        features: zod_1.z.array(zod_1.z.object({ icon: zod_1.z.string().max(60).optional(), title: zod_1.z.string().min(1).max(120), description: zod_1.z.string().max(600), link: zod_1.z.string().max(2048).optional() }).strict()).min(1).max(12),
        columns: zod_1.z.number().int().min(1).max(4).default(3),
        style: zod_1.z.enum(["cards", "bordered", "simple", "icon-left"]).default("cards"),
    })
        .strict(),
    defaults: { features: [], columns: 3, style: "cards" },
    props: [
        { key: "features", label: "Features", type: "repeater", group: "content", maxItems: 12, itemFields: [
                { key: "icon", label: "Icon", type: "icon", group: "style" },
                { key: "title", label: "Title", type: "text", group: "content" },
                { key: "description", label: "Description", type: "textarea", group: "content" },
                { key: "link", label: "Link", type: "url", group: "content" },
            ] },
        { key: "columns", label: "Columns", type: "number", group: "style", default: 3, min: 1, max: 4 },
        { key: "style", label: "Style", type: "select", group: "style", default: "cards", options: [
                { label: "Cards", value: "cards" }, { label: "Bordered", value: "bordered" },
                { label: "Simple", value: "simple" }, { label: "Icon left", value: "icon-left" },
            ] },
    ],
    source: "builtin",
});
registry_1.blockRegistry.register({
    type: "timeline",
    version: 1,
    label: "Timeline",
    description: "Vertical milestone list with dates.",
    category: "dynamic",
    icon: "git-commit-vertical",
    tags: ["dynamic", "timeline", "about"],
    container: false,
    schema: zod_1.z
        .object({
        items: zod_1.z.array(zod_1.z.object({ date: zod_1.z.string().max(40), title: zod_1.z.string().min(1).max(160), description: zod_1.z.string().max(600).optional() }).strict()).min(1).max(24),
    })
        .strict(),
    defaults: { items: [{ date: "2024", title: "Founded", description: "The first version shipped." }] },
    props: [
        { key: "items", label: "Milestones", type: "repeater", group: "content", maxItems: 24, itemFields: [
                { key: "date", label: "Date", type: "text", group: "content" },
                { key: "title", label: "Title", type: "text", group: "content" },
                { key: "description", label: "Description", type: "textarea", group: "content" },
            ] },
    ],
    source: "builtin",
});
registry_1.blockRegistry.register({
    type: "search",
    version: 1,
    label: "Search",
    description: "Site search input wired to the search route.",
    category: "dynamic",
    icon: "search",
    tags: ["dynamic", "search"],
    container: false,
    schema: zod_1.z.object({ placeholder: zod_1.z.string().max(60).default("Search pages..."), scope: zod_1.z.enum(["pages", "collections", "all"]).default("all") }).strict(),
    defaults: { placeholder: "Search pages...", scope: "all" },
    props: [
        { key: "placeholder", label: "Placeholder", type: "text", group: "content", default: "Search pages..." },
        { key: "scope", label: "Scope", type: "select", group: "behavior", default: "all", options: [
                { label: "All", value: "all" }, { label: "Pages", value: "pages" }, { label: "Collections", value: "collections" },
            ] },
    ],
    source: "builtin",
});
//# sourceMappingURL=dynamic.js.map