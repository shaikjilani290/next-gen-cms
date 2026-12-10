import { BlockRegistry } from "@yourcms/block-registry";
import type { ThemeManifestInput, ThemePageDefinitionInput } from "./manifest";

export interface GeneratedBlock {
  id: string;
  type: string;
  version: number;
  props: Record<string, unknown>;
  children?: GeneratedBlock[];
  styles?: Record<string, unknown>;
  animation?: Record<string, unknown>;
}

interface Recipe {
  type: string;
  props?: Record<string, unknown>;
  styles?: Record<string, unknown>;
  children?: Recipe[];
}

let counter = 0;
function blockId(type: string): string {
  counter += 1;
  return `${type.replace(/[^a-z0-9]/g, "")}-${Date.now().toString(36)}${counter.toString(36)}`.slice(0, 48);
}

function toBlock(registry: BlockRegistry, tree: Recipe): GeneratedBlock {
  const registered = registry.get(tree.type);
  if (!registered) {
    // A theme referencing a removed block must not break installation.
    return { id: blockId("spacer"), type: "spacer", version: 1, props: { height: "2rem", showOnMobile: false } };
  }
  const block: GeneratedBlock = {
    id: blockId(tree.type),
    type: tree.type,
    version: registered.version,
    props: { ...registered.defaults, ...(tree.props ?? {}) },
  };
  if (tree.styles) block.styles = tree.styles;
  if (registered.container && Array.isArray(tree.children)) {
    block.children = tree.children.map((child) => toBlock(registry, child));
  }
  return block;
}

function text(value: string, extra: Record<string, unknown> = {}): Recipe {
  return { type: "paragraph", props: { text: value, ...extra } };
}

function pricingRecipe(): Recipe {
  return {
    type: "pricing-table",
    props: {
      billingToggle: true,
      plans: [
        { name: "Starter", price: "$0", period: "/month", features: ["1 site", "Community support"], ctaLabel: "Start free", ctaHref: "/register", highlight: false },
        { name: "Growth", price: "$29", period: "/month", features: ["10 sites", "Custom domains", "Email support"], ctaLabel: "Start trial", ctaHref: "/register", highlight: true },
      ],
    },
  };
}

/** Deterministic starter layouts per well-known slug, with a generic fallback. */
function pageRecipes(theme: ThemeManifestInput, page: ThemePageDefinitionInput): Recipe[] {
  const tags = new Set(theme.tags);
  if (page.slug === "/") {
    return [
      {
        type: "hero",
        props: {
          heading: { text: page.title },
          subheading: [{ text: page.description ?? theme.description }],
          background: "gradient",
          height: "lg",
          align: "center",
          buttons: [
            { label: "Get started", href: "/register", style: "primary", newTab: false },
            { label: "Learn more", href: "/about", style: "outline", newTab: false },
          ],
        },
      },
      {
        type: "section",
        props: { container: "boxed", gap: "lg", paddingY: "lg", background: "none", divider: false, columns: "auto" },
        children: [
          { type: "heading", props: { text: "Everything you need to launch", level: 2, align: "center", size: "lg" } },
          {
            type: "feature-grid",
            props: {
              columns: 3,
              style: "cards",
              features: [
                { icon: "zap", title: "Fast by default", description: "Static-first rendering with instant previews." },
                { icon: "shield", title: "Secure", description: "Server-side validation on every payload." },
                { icon: "layers", title: "Flexible", description: "Compose any page from block primitives." },
              ],
            },
          },
        ],
      },
      {
        type: "stats",
        props: {
          columns: 3,
          animate: true,
          items: [{ value: "99.98", suffix: "%", label: "Uptime" }, { value: "2", suffix: " min", label: "Setup" }],
        },
      },
      {
        type: "section",
        props: { container: "narrow", gap: "md", paddingY: "xl", background: "muted", divider: false, columns: "auto" },
        children: [
          { type: "heading", props: { text: "Ready when you are", level: 2, align: "center", size: "xl" } },
          text("Start free, publish in minutes, upgrade only when you grow."),
          { type: "cta-button", props: { label: "Create your site", href: "/register", variant: "primary", size: "lg", align: "center" } },
        ],
      },
    ];
  }
  if (page.slug === "/about") {
    return [
      { type: "heading", props: { text: page.title, level: 1, size: "xl" } },
      text(page.description ?? theme.description, { lead: true }),
      {
        type: "timeline",
        props: { items: [{ date: "Today", title: "Where we are", description: "Serving teams in 40+ countries." }] },
      },
      { type: "team", props: { columns: 3, style: "cards", members: [{ name: "Your first teammate", role: "Role", bio: "Replace this placeholder with a real team member from the builder." }] } },
    ];
  }
  if (page.slug === "/contact") {
    return [
      { type: "heading", props: { text: page.title, level: 1, size: "xl" } },
      text("Tell us what you need - we answer within one business day."),
      {
        type: "columns",
        props: { count: 2, ratio: "equal", gap: "lg", align: "top" },
        children: [
          { type: "form", props: { formId: "", layout: "stacked", showLabels: true } },
          {
            type: "contact-card",
            props: {
              heading: "Reach us",
              lines: [{ icon: "mail", label: "Email", value: "hello@example.com", href: "mailto:hello@example.com" }],
            },
          },
        ],
      },
    ];
  }
  if (page.slug === "/pricing") {
    return [
      { type: "heading", props: { text: "Simple pricing", level: 1, align: "center", size: "xl" } },
      text("Start free. Upgrade when the team grows.", { align: "center" }),
      pricingRecipe(),
    ];
  }
  if (page.slug.startsWith("/blog")) {
    return [
      { type: "heading", props: { text: page.title, level: 1, size: "xl" } },
      {
        type: "collection-list",
        props: {
          collectionId: "",
          layout: "cards",
          pageSize: 9,
          columns: 3,
          showImage: true,
          showExcerpt: true,
          showDate: true,
          orderBy: "published-desc",
          pagination: "load-more",
        },
      },
    ];
  }
  const fallback: Recipe[] = [
    { type: "heading", props: { text: page.title, level: 1, size: "xl" } },
    page.description ? text(page.description, { lead: true }) : text("Add your content here from the builder."),
  ];
  if (tags.has("saas") || tags.has("business")) {
    fallback.push({
      type: "feature-grid",
      props: {
        columns: 3,
        style: "cards",
        features: [{ icon: "zap", title: "A feature", description: "Replace this placeholder with your own feature copy." }],
      },
    });
  }
  // NOTE: no gallery fallback here - gallery items require media references and
  // an empty/placeholder grid would render broken figures on a fresh site.
  return fallback;
}

/**
 * A theme is a CONTENT GENERATOR: it derives a starter page tree for each page
 * definition. Generated pages are stored as normal editable pages, so switching
 * theme never rewrites content the editor touched.
 */
export function generatePageContent(
  registry: BlockRegistry,
  theme: ThemeManifestInput,
  page: ThemePageDefinitionInput,
): { blocks: GeneratedBlock[] } {
  if (page.content && typeof page.content === "object") {
    const provided = page.content as { blocks?: GeneratedBlock[] };
    if (Array.isArray(provided.blocks)) return { blocks: provided.blocks };
  }
  return { blocks: pageRecipes(theme, page).map((recipe) => toBlock(registry, recipe)) };
}

/** Header / footer / sidebar tree for a layout definition. */
export function generateSlotBlocks(registry: BlockRegistry, blocks: unknown[]): GeneratedBlock[] {
  return (blocks as Recipe[]).map((recipe) => toBlock(registry, recipe));
}

