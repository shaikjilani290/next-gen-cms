import type { AnimationConfig, ContentBlock } from "@yourcms/shared-types";

/**
 * YourCMS animation engine.
 *
 * Two halves:
 *  1. This module — trusted, browser-safe helpers used by the API (public
 *     render injection) and the dashboard builder (canvas config collection).
 *     Type-only imports keep it dependency-free at runtime.
 *  2. `runtime/animation-runtime.js` — the platform-owned browser IIFE served
 *     at `/animation-runtime.js`. It reads the per-page config JSON and drives
 *     GSAP/ScrollTrigger. Users never author JavaScript: only validated
 *     `AnimationConfig` JSON (preset/trigger/duration/easing/...) crosses the
 *     boundary, and the runtime maps presets through a fixed trusted table.
 *
 * Visibility contract: content is NEVER hidden by CSS. Hidden from-states are
 * applied by GSAP at runtime only, so pages render fully with JavaScript
 * disabled, and `prefers-reduced-motion` skips all animation setup.
 */

/** Presets the runtime knows how to animate (mirrors shared-types union). */
export const ANIMATION_PRESETS = [
  "fade-in",
  "fade-out",
  "slide-up",
  "slide-down",
  "slide-left",
  "slide-right",
  "zoom-in",
  "zoom-out",
  "rotate",
  "stagger",
  "reveal",
  "parallax",
  "scale",
  "scroll-progress",
  "counter",
  "text-reveal",
] as const;

export const ANIMATION_TRIGGERS = ["on-load", "on-scroll", "on-hover"] as const;

/** Walk a block tree and collect animation configs keyed by block id. */
export function collectAnimationConfigs(blocks: ContentBlock[] | null | undefined): Record<string, AnimationConfig> {
  const configs: Record<string, AnimationConfig> = {};
  const walk = (list: ContentBlock[] | null | undefined): void => {
    for (const block of list ?? []) {
      if (!block || typeof block !== "object") continue;
      const animation = (block as ContentBlock).animation;
      if (animation && typeof animation === "object" && typeof animation.preset === "string" && animation.preset) {
        configs[String((block as ContentBlock).id)] = animation;
      }
      walk((block as ContentBlock).children);
    }
  };
  walk(blocks);
  return configs;
}

/** True when any block in the tree carries an animation config. */
export function hasAnimations(blocks: ContentBlock[] | null | undefined): boolean {
  return Object.keys(collectAnimationConfigs(blocks)).length > 0;
}

/**
 * Element id the renderer gives a block (blocks-layout.ts blockShell):
 * "yc-" + id with every character outside [A-Za-z0-9_-] stripped. The runtime
 * must use the identical sanitiser to find elements.
 */
export function animationElementId(blockId: string): string {
  return "yc-" + String(blockId).replace(/[^a-zA-Z0-9_-]/g, "");
}

/**
 * Build the trusted script block injected into published documents (and the
 * builder canvas) when a page contains animated blocks:
 *  - a JSON config script (blockId -> AnimationConfig), escaped against
 *    `</script>` breakout,
 *  - defer-ordered vendor GSAP + ScrollTrigger + the platform runtime.
 * `runtimeBase` prefixes the script URLs ("." for same-origin public pages,
 * the API origin for cross-origin builder iframes).
 */
export function buildAnimationTags(configs: Record<string, AnimationConfig>, runtimeBase = ""): string {
  const json = JSON.stringify(configs)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026");
  // Empty base => root-relative ("/vendor/..."), correct for pages served by
  // the API on any host. The builder canvas passes the absolute API origin.
  const trimmedBase = runtimeBase.replace(/\/+$/, "");
  const base = trimmedBase ? trimmedBase + "/" : "/";
  return (
    '<script type="application/json" id="yc-anim-config">' +
    json +
    "</script>" +
    '<script defer src="' + base + 'vendor/gsap.min.js"></script>' +
    '<script defer src="' + base + 'vendor/ScrollTrigger.min.js"></script>' +
    '<script defer src="' + base + 'animation-runtime.js"></script>'
  );
}