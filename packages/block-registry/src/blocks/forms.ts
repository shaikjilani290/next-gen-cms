import { z } from "zod";
import { blockRegistry } from "../registry";

blockRegistry.register({
  type: "form",
  version: 1,
  label: "Form",
  description: "Render a form built in the Forms tab (validation + spam protection applied server-side).",
  category: "forms",
  icon: "file-text",
  tags: ["forms", "contact", "leads"],
  container: false,
  schema: z
    .object({
      formId: z.string().max(64),
      layout: z.enum(["stacked", "two-column"]).default("stacked"),
      submitLabel: z.string().max(40).optional(),
      successMessage: z.string().max(300).optional(),
      showLabels: z.boolean().default(true),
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

blockRegistry.register({
  type: "newsletter",
  version: 1,
  label: "Newsletter",
  description: "Inline email capture wired to a Forms collection.",
  category: "forms",
  icon: "mail-plus",
  tags: ["forms", "email", "growth"],
  container: false,
  schema: z
    .object({
      heading: z.string().max(160).optional(),
      description: z.string().max(300).optional(),
      buttonLabel: z.string().max(40).default("Subscribe"),
      placeholder: z.string().max(60).default("you@company.com"),
      consentLabel: z.string().max(200).optional(),
      layout: z.enum(["inline", "stacked"]).default("inline"),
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

blockRegistry.register({
  type: "cta-button",
  version: 1,
  label: "Button / CTA",
  description: "Standalone call-to-action with icon and analytics event.",
  category: "forms",
  icon: "mouse-pointer-click",
  tags: ["cta", "button"],
  container: false,
  schema: z
    .object({
      label: z.string().min(1).max(60),
      href: z.string().max(2048).default("#"),
      variant: z.enum(["primary", "secondary", "outline", "ghost", "link"]).default("primary"),
      size: z.enum(["sm", "md", "lg"]).default("md"),
      icon: z.string().max(60).optional(),
      iconPosition: z.enum(["left", "right"]).default("right"),
      fullWidth: z.boolean().default(false),
      newTab: z.boolean().default(false),
      analyticsEvent: z.string().max(60).optional(),
      align: z.enum(["left", "center", "right"]).default("left"),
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

blockRegistry.register({
  type: "contact-card",
  version: 1,
  label: "Contact card",
  description: "Address, email, phone and hours with optional map link.",
  category: "forms",
  icon: "map-pin",
  tags: ["forms", "contact"],
  container: false,
  schema: z
    .object({
      lines: z.array(z.object({ icon: z.string().max(60).optional(), label: z.string().max(60).optional(), value: z.string().max(300), href: z.string().max(2048).optional() }).strict()).max(8),
      heading: z.string().max(80).optional(),
      mapEmbedUrl: z.string().max(2048).optional(),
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

