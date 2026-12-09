import { z } from "zod";
import { blockRegistry } from "../registry";

export const navLinkSchema = z
  .object({
    label: z.string().min(1).max(60),
    href: z.string().max(2048),
    newTab: z.boolean().default(false),
    icon: z.string().max(60).optional(),
    highlight: z.boolean().default(false),
    children: z
      .array(z.object({ label: z.string().min(1).max(60), href: z.string().max(2048), description: z.string().max(160).optional() }).strict())
      .max(12)
      .default([]),
  })
  .strict();

blockRegistry.register({
  type: "navbar",
  version: 1,
  label: "Navbar",
  description: "Primary navigation with links, CTA and mobile drawer.",
  category: "navigation",
  icon: "menu",
  tags: ["navigation", "header"],
  container: false,
  schema: z
    .object({
      links: z.array(navLinkSchema).max(12).default([]),
      ctaLabel: z.string().max(40).optional(),
      ctaHref: z.string().max(2048).optional(),
      style: z.enum(["solid", "transparent", "glass", "bordered"]).default("solid"),
      sticky: z.boolean().default(true),
      showLogo: z.boolean().default(true),
      logoMediaId: z.string().max(64).optional(),
      centerLinks: z.boolean().default(false),
      mobile: z.enum(["drawer", "sheet", "inline"]).default("drawer"),
    })
    .strict(),
  defaults: {
    links: [
      { label: "Home", href: "/", newTab: false, highlight: false, children: [] },
      { label: "Features", href: "/#features", newTab: false, highlight: false, children: [] },
      { label: "Pricing", href: "/pricing", newTab: false, highlight: false, children: [] },
    ],
    style: "solid",
    sticky: true,
    showLogo: true,
    centerLinks: false,
    mobile: "drawer",
  },
  props: [
    { key: "links", label: "Links", type: "repeater", group: "content", maxItems: 12, itemFields: [
      { key: "label", label: "Label", type: "text", group: "content" },
      { key: "href", label: "Link", type: "url", group: "content" },
      { key: "newTab", label: "Open in new tab", type: "boolean", group: "behavior" },
    ] },
    { key: "ctaLabel", label: "CTA label", type: "text", group: "content" },
    { key: "ctaHref", label: "CTA link", type: "url", group: "content" },
    { key: "style", label: "Style", type: "select", group: "style", default: "solid", options: [
      { label: "Solid", value: "solid" }, { label: "Transparent", value: "transparent" },
      { label: "Glass", value: "glass" }, { label: "Bordered", value: "bordered" },
    ] },
    { key: "sticky", label: "Sticky on scroll", type: "boolean", group: "behavior", default: true },
    { key: "showLogo", label: "Show logo", type: "boolean", group: "style", default: true },
    { key: "logoMediaId", label: "Custom logo", type: "media", group: "style" },
    { key: "mobile", label: "Mobile navigation", type: "select", group: "behavior", default: "drawer", options: [
      { label: "Drawer", value: "drawer" }, { label: "Sheet", value: "sheet" }, { label: "Inline", value: "inline" },
    ] },
  ],
  source: "builtin",
});

blockRegistry.register({
  type: "breadcrumbs",
  version: 1,
  label: "Breadcrumbs",
  description: "Hierarchical navigation trail generated from the page tree.",
  category: "navigation",
  icon: "chevrons-right",
  tags: ["navigation", "seo"],
  container: false,
  schema: z.object({ showHome: z.boolean().default(true), homeLabel: z.string().max(40).default("Home"), align: z.enum(["left", "center"]).default("left") }).strict(),
  defaults: { showHome: true, homeLabel: "Home", align: "left" },
  props: [
    { key: "showHome", label: "Show home item", type: "boolean", group: "content", default: true },
    { key: "homeLabel", label: "Home label", type: "text", group: "content", default: "Home" },
    { key: "align", label: "Alignment", type: "select", group: "style", default: "left", options: [
      { label: "Left", value: "left" }, { label: "Center", value: "center" },
    ] },
  ],
  source: "builtin",
});

blockRegistry.register({
  type: "footer",
  version: 1,
  label: "Footer",
  description: "Multi-column footer with link groups, socials and legal row.",
  category: "navigation",
  icon: "panel-bottom",
  tags: ["navigation", "footer"],
  container: false,
  schema: z
    .object({
      tagline: z.string().max(300).optional(),
      groups: z
        .array(
          z
            .object({
              title: z.string().max(60),
              links: z.array(z.object({ label: z.string().min(1).max(60), href: z.string().max(2048) }).strict()).max(10),
            })
            .strict(),
        )
        .max(5)
        .default([]),
      socials: z
        .array(
          z
            .object({
              platform: z.enum(["x", "linkedin", "github", "instagram", "facebook", "youtube", "tiktok", "dribbble"]),
              href: z.string().max(2048),
            })
            .strict(),
        )
        .max(8)
        .default([]),
      newsletter: z.boolean().default(false),
      copyright: z.string().max(200).optional(),
      legalLinks: z.array(z.object({ label: z.string().max(60), href: z.string().max(2048) }).strict()).max(6).default([]),
      showLogo: z.boolean().default(true),
      background: z.enum(["surface", "muted", "dark", "gradient"]).default("muted"),
    })
    .strict(),
  defaults: {
    groups: [
      { title: "Product", links: [{ label: "Features", href: "/#features" }, { label: "Pricing", href: "/pricing" }] },
      { title: "Company", links: [{ label: "About", href: "/about" }, { label: "Contact", href: "/contact" }] },
    ],
    socials: [],
    newsletter: false,
    legalLinks: [],
    showLogo: true,
    background: "muted",
  },
  props: [
    { key: "tagline", label: "Tagline", type: "textarea", group: "content" },
    { key: "groups", label: "Link groups", type: "repeater", group: "content", maxItems: 5, itemFields: [
      { key: "title", label: "Group title", type: "text", group: "content" },
    ] },
    { key: "socials", label: "Social links", type: "repeater", group: "content", maxItems: 8, itemFields: [
      { key: "platform", label: "Platform", type: "select", group: "content", options: [
        { label: "X", value: "x" }, { label: "LinkedIn", value: "linkedin" }, { label: "GitHub", value: "github" },
        { label: "Instagram", value: "instagram" }, { label: "Facebook", value: "facebook" },
        { label: "YouTube", value: "youtube" }, { label: "TikTok", value: "tiktok" }, { label: "Dribbble", value: "dribbble" },
      ] },
      { key: "href", label: "Link", type: "url", group: "content" },
    ] },
    { key: "newsletter", label: "Include newsletter signup", type: "boolean", group: "content", default: false },
    { key: "copyright", label: "Copyright line", type: "text", group: "content" },
    { key: "background", label: "Background", type: "select", group: "style", default: "muted", options: [
      { label: "Surface", value: "surface" }, { label: "Muted", value: "muted" },
      { label: "Dark", value: "dark" }, { label: "Gradient", value: "gradient" },
    ] },
  ],
  source: "builtin",
});

blockRegistry.register({
  type: "tabs",
  version: 1,
  label: "Tabs",
  description: "Tabbed content panels (accessible, keyboard navigable).",
  category: "navigation",
  icon: "panel-top-close",
  tags: ["navigation", "content"],
  container: true,
  schema: z
    .object({
      items: z.array(z.object({ label: z.string().min(1).max(60), icon: z.string().max(60).optional(), anchor: z.string().max(40).optional() }).strict()).min(1).max(6),
      style: z.enum(["pill", "underline", "boxed"]).default("pill"),
    })
    .strict(),
  defaults: { items: [{ label: "Overview" }, { label: "Details" }], style: "pill" },
  props: [
    { key: "items", label: "Tabs", type: "repeater", group: "content", maxItems: 6, itemFields: [
      { key: "label", label: "Label", type: "text", group: "content" },
      { key: "icon", label: "Icon", type: "icon", group: "style" },
    ] },
    { key: "style", label: "Style", type: "select", group: "style", default: "pill", options: [
      { label: "Pill", value: "pill" }, { label: "Underline", value: "underline" }, { label: "Boxed", value: "boxed" },
    ] },
  ],
  source: "builtin",
});

blockRegistry.register({
  type: "anchor-nav",
  version: 1,
  label: "Anchor navigation",
  description: "Sticky in-page table of contents.",
  category: "navigation",
  icon: "list-ordered",
  tags: ["navigation", "toc"],
  container: false,
  schema: z.object({ title: z.string().max(80).optional(), sticky: z.boolean().default(true), smoothScroll: z.boolean().default(true) }).strict(),
  defaults: { sticky: true, smoothScroll: true },
  props: [
    { key: "title", label: "Title", type: "text", group: "content" },
    { key: "sticky", label: "Sticky", type: "boolean", group: "behavior", default: true },
    { key: "smoothScroll", label: "Smooth scroll", type: "boolean", group: "behavior", default: true },
  ],
  source: "builtin",
});

