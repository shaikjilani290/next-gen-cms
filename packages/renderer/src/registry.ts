import type { ContentBlock } from "@yourcms/shared-types";
import { escapeHtml, type RenderContext } from "./html";
import { blockShell, type BlockRenderer } from "./blocks-layout";
import { badgeRenderer, headingRenderer, listRenderer, paragraphRenderer, quoteRenderer, richTextRenderer } from "./blocks-text";
import { galleryRenderer, imageRenderer, logoCloudRenderer, videoRenderer } from "./blocks-media";
import { anchorNavRenderer, breadcrumbsRenderer, footerRenderer, navbarRenderer, searchRenderer, tabsRenderer } from "./blocks-nav";
import {
  contactCardRenderer,
  ctaButtonRenderer,
  faqRenderer,
  featureGridRenderer,
  formRenderer,
  heroRenderer,
  newsletterRenderer,
  pricingTableRenderer,
  statsRenderer,
  teamRenderer,
  testimonialsRenderer,
  timelineRenderer,
} from "./blocks-composite";
import { cardRenderer, columnsRenderer, containerRenderer, dividerRenderer, gridRenderer, sectionRenderer, spacerRenderer } from "./blocks-layout";

/**
 * type -> renderer. Every registered block type must appear here; the renderer
 * test asserts registry parity so a new block cannot silently disappear.
 */
export const BLOCK_RENDERERS: Record<string, BlockRenderer> = {
  section: sectionRenderer,
  container: containerRenderer,
  grid: gridRenderer,
  columns: columnsRenderer,
  spacer: spacerRenderer,
  divider: dividerRenderer,
  card: cardRenderer,
  heading: headingRenderer,
  paragraph: paragraphRenderer,
  "rich-text": richTextRenderer,
  badge: badgeRenderer,
  quote: quoteRenderer,
  list: listRenderer,
  image: imageRenderer,
  gallery: galleryRenderer,
  video: videoRenderer,
  "logo-cloud": logoCloudRenderer,
  hero: heroRenderer,
  navbar: navbarRenderer,
  breadcrumbs: breadcrumbsRenderer,
  footer: footerRenderer,
  tabs: tabsRenderer,
  "anchor-nav": anchorNavRenderer,
  search: searchRenderer,
  form: formRenderer,
  newsletter: newsletterRenderer,
  "cta-button": ctaButtonRenderer,
  "contact-card": contactCardRenderer,
  "collection-list": (block, _context) => blockShell(block, '<div class="yc-collection-list" data-yc-collection></div>'),
  "collection-entry": (block) => blockShell(block, '<article class="yc-collection-entry"></article>'),
  // Linked reusable component. Public rendering hydrates refs from published
  // component content BEFORE render (unresolved refs are dropped), so this
  // fallback box only appears in the builder canvas / tokened draft preview,
  // where an actionable warning is the correct behaviour.
  "component-ref": (block) => {
    const props = (block.props ?? {}) as { componentId?: unknown };
    const componentId = typeof props.componentId === "string" ? props.componentId : "";
    return blockShell(
      block,
      '<div class="yc-component-ref" data-yc-component="' + escapeHtml(componentId) + '">' +
        "<p>Component unavailable — publish the component or re-link this instance.</p>" +
      "</div>",
    );
  },
  "pricing-table": pricingTableRenderer,
  stats: statsRenderer,
  faq: faqRenderer,
  testimonials: testimonialsRenderer,
  team: teamRenderer,
  "feature-grid": featureGridRenderer,
  timeline: timelineRenderer,
};

/** Data-driven blocks whose markup is filled by the server or client. */
export const DYNAMIC_BLOCKS = new Set(["collection-list", "collection-entry"]);

export interface RenderOptions extends RenderContext {
  /** Blocks that failed validation should still occupy space, not crash a page. */
  onError?: (block: ContentBlock, error: Error) => void;
}

export function renderBlock(block: ContentBlock, context: RenderOptions): string {
  const renderer = BLOCK_RENDERERS[block.type];
  if (!renderer) {
    // Unknown type (e.g. a plugin was disabled): render a visible placeholder.
    return '<div class="yc-block yc-block-missing" data-block-type="' + escapeHtml(block.type) + '"></div>';
  }
  try {
    return renderer(block, context, (child) => renderBlock(child, context));
  } catch (error) {
    context.onError?.(block, error as Error);
    return '<div class="yc-block yc-block-error" data-block-type="' + escapeHtml(block.type) + '"></div>';
  }
}

export function renderBlocks(blocks: ContentBlock[], context: RenderOptions): string {
  return (blocks ?? []).map((block) => renderBlock(block, context)).join("\n");
}
