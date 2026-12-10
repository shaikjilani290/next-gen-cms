import type { ContentBlock } from "@yourcms/shared-types";
import type { PublishedComponentEntry } from "@/lib/types";

/**
 * Client-side mirror of the server component hydration (ADR-020).
 *
 * Expands every `component-ref` in a block tree into the component's
 * PUBLISHED content so the builder canvas renders exactly what the public
 * site would render. Unresolved references (missing/unpublished/archived,
 * cyclic, over depth) are KEPT so the renderer's warning box surfaces in the
 * editor — the public path drops them instead.
 *
 * Expanded blocks receive deterministic per-instance ids (`c<seq>-<orig>`),
 * unique within the page and stable across renders of the same content. The
 * returned maps let the canvas translate DOM ids back to the document's
 * reference blocks for selection, hover, outlines and drop targets.
 */

/** Hard cap on nested component expansion depth (mirrors the server). */
export const MAX_COMPONENT_DEPTH = 6;

export interface HydrateResult {
  blocks: ContentBlock[];
  /** rendered block id -> owning component-ref block id */
  idToRef: Map<string, string>;
  /** component-ref block id -> first rendered block id (for outlines) */
  refToFirst: Map<string, string>;
}

export function containsComponentRef(blocks: ContentBlock[] | null | undefined): boolean {
  return (blocks ?? []).some(
    (block) => block?.type === "component-ref" || containsComponentRef(block?.children),
  );
}

export function hydrateComponents(
  blocks: ContentBlock[] | null | undefined,
  componentMap: Record<string, PublishedComponentEntry>,
): HydrateResult {
  const input = Array.isArray(blocks) ? blocks : [];
  const idToRef = new Map<string, string>();
  const refToFirst = new Map<string, string>();
  if (!containsComponentRef(input)) {
    return { blocks: input, idToRef, refToFirst };
  }

  let seq = 0;
  const sanitize = (value: string): string => String(value ?? "").replace(/[^a-zA-Z0-9_-]/g, "");

  const expand = (list: ContentBlock[], visited: Set<string>, depth: number): ContentBlock[] => {
    const out: ContentBlock[] = [];
    for (const block of list) {
      if (!block || typeof block !== "object") continue;
      if (block.type === "component-ref") {
        const rawId = (block.props as { componentId?: unknown } | undefined)?.componentId;
        const cid = typeof rawId === "string" ? rawId.trim() : "";
        const comp = cid ? componentMap[cid] : undefined;
        const resolvable =
          comp !== undefined &&
          Array.isArray(comp.blocks) &&
          !visited.has(cid) &&
          depth < MAX_COMPONENT_DEPTH;
        if (!resolvable) {
          // Keep the reference: the canvas renderer shows an actionable warning.
          out.push(block);
          continue;
        }
        const nextVisited = new Set(visited);
        nextVisited.add(cid);
        seq += 1;
        const tag = `c${seq.toString(36)}`;
        const used = new Set<string>();
        const reid = (source: ContentBlock): ContentBlock => {
          const base = `${tag}-${sanitize(source.id).slice(0, 28) || "blk"}`;
          let candidate = base;
          let suffix = 2;
          while (used.has(candidate)) {
            candidate = `${base}-${suffix}`;
            suffix += 1;
          }
          used.add(candidate);
          idToRef.set(candidate, block.id);
          if (!refToFirst.has(block.id)) refToFirst.set(block.id, candidate);
          return { ...source, id: candidate, children: source.children ? source.children.map(reid) : source.children };
        };
        out.push(...expand(comp.blocks.map(reid), nextVisited, depth + 1));
        continue;
      }
      if (block.children && block.children.length > 0) {
        out.push({ ...block, children: expand(block.children, visited, depth + 1) });
      } else {
        out.push(block);
      }
    }
    return out;
  };

  return { blocks: expand(input, new Set(), 0), idToRef, refToFirst };
}