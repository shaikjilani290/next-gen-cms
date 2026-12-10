import type { ContentBlock } from "@yourcms/shared-types";

/**
 * Immutable operations on the block tree. Every mutation returns a new tree;
 * the editor store snapshots these for undo/redo.
 */

const ID_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";

/** Block ids must survive the renderer's id sanitiser ([a-zA-Z0-9_-]) 1:1. */
export function newBlockId(type: string): string {
  let random = "";
  const values = crypto.getRandomValues(new Uint8Array(10));
  for (const value of values) random += ID_ALPHABET[value % ID_ALPHABET.length];
  return `${type.replace(/[^a-z0-9]/g, "").slice(0, 12)}-${Date.now().toString(36)}${random}`.slice(0, 48);
}

export interface NodeLocation {
  block: ContentBlock;
  /** The array that contains the block (root or a container's children). */
  list: ContentBlock[];
  index: number;
  /** Ancestor chain, root-first, excluding the block itself. */
  ancestors: ContentBlock[];
}

export function findNode(blocks: ContentBlock[], id: string): NodeLocation | null {
  for (let index = 0; index < blocks.length; index += 1) {
    const block = blocks[index];
    if (block.id === id) return { block, list: blocks, index, ancestors: [] };
    if (block.children?.length) {
      const found = findInChildren(block, id, [block]);
      if (found) return found;
    }
  }
  return null;
}

function findInChildren(block: ContentBlock, id: string, ancestors: ContentBlock[]): NodeLocation | null {
  const children = block.children ?? [];
  for (let index = 0; index < children.length; index += 1) {
    const child = children[index];
    if (child.id === id) return { block: child, list: children, index, ancestors };
    if (child.children?.length) {
      const found = findInChildren(child, id, [...ancestors, block]);
      if (found) return found;
    }
  }
  return null;
}

/** True when `maybeDescendantId` lives inside the subtree of `ancestorId`. */
export function isDescendant(blocks: ContentBlock[], ancestorId: string, maybeDescendantId: string): boolean {
  const location = findNode(blocks, ancestorId);
  if (!location) return false;
  return findNode(location.block.children ?? [], maybeDescendantId) !== null;
}

export function updateBlock(blocks: ContentBlock[], id: string, updater: (block: ContentBlock) => ContentBlock): ContentBlock[] {
  return blocks.map((block) => {
    if (block.id === id) return updater(block);
    if (block.children?.length) return { ...block, children: updateBlock(block.children, id, updater) };
    return block;
  });
}

export function insertBlock(
  blocks: ContentBlock[],
  target: { containerId: string | null; index: number },
  block: ContentBlock,
): ContentBlock[] {
  if (target.containerId === null) {
    const next = [...blocks];
    next.splice(Math.max(0, Math.min(target.index, next.length)), 0, block);
    return next;
  }
  return updateBlock(blocks, target.containerId, (container) => {
    const children = [...(container.children ?? [])];
    children.splice(Math.max(0, Math.min(target.index, children.length)), 0, block);
    return { ...container, children };
  });
}

export function removeBlock(blocks: ContentBlock[], id: string): ContentBlock[] {
  return blocks
    .filter((block) => block.id !== id)
    .map((block) => (block.children?.length ? { ...block, children: removeBlock(block.children, id) } : block));
}

export function moveBlock(
  blocks: ContentBlock[],
  id: string,
  target: { containerId: string | null; index: number },
): ContentBlock[] {
  const location = findNode(blocks, id);
  if (!location) return blocks;
  // Never drop a block into itself or its own subtree.
  if (target.containerId === id || isDescendant(blocks, id, target.containerId ?? "")) return blocks;

  const parentId = location.ancestors.length > 0 ? location.ancestors[location.ancestors.length - 1].id : null;
  const sameList = parentId === target.containerId;
  // Removing the block first shifts indices when it sat before the target.
  const index = sameList && location.index < target.index ? target.index - 1 : target.index;

  const without = removeBlock(blocks, id);
  let containerId = target.containerId;
  if (containerId !== null) {
    const containerLocation = findNode(without, containerId);
    if (!containerLocation) return blocks;
    return insertBlock(without, { containerId, index: Math.max(0, Math.min(index, (containerLocation.block.children ?? []).length)) }, location.block);
  }
  return insertBlock(without, { containerId: null, index: Math.max(0, Math.min(index, without.length)) }, location.block);
}

/** Deep clone with freshly generated ids (paste/duplicate safety). */
export function reid(block: ContentBlock): ContentBlock {
  return {
    ...block,
    id: newBlockId(block.type),
    children: block.children?.map(reid),
    props: JSON.parse(JSON.stringify(block.props ?? {})),
    styles: block.styles ? { ...block.styles } : block.styles,
    responsive: block.responsive ? JSON.parse(JSON.stringify(block.responsive)) : block.responsive,
    animation: block.animation ? { ...block.animation } : block.animation,
    bindings: block.bindings ? block.bindings.map((binding) => ({ ...binding })) : block.bindings,
  };
}

export function countBlocks(blocks: ContentBlock[]): number {
  return blocks.reduce((total, block) => total + 1 + countBlocks(block.children ?? []), 0);
}

export function maxDepth(blocks: ContentBlock[], depth = 1): number {
  let deepest = blocks.length > 0 ? depth : 0;
  for (const block of blocks) {
    if (block.children?.length) deepest = Math.max(deepest, maxDepth(block.children, depth + 1));
  }
  return deepest;
}

export function walkBlocks(blocks: ContentBlock[], visit: (block: ContentBlock, ancestors: ContentBlock[]) => void, ancestors: ContentBlock[] = []) {
  for (const block of blocks) {
    visit(block, ancestors);
    if (block.children?.length) walkBlocks(block.children, visit, [...ancestors, block]);
  }
}

/** Dot-path get/set for nested props such as "heading.text". */
export function getPath(source: Record<string, unknown>, path: string): unknown {
  return path.split(".").reduce<unknown>((cursor, segment) => {
    if (cursor && typeof cursor === "object") return (cursor as Record<string, unknown>)[segment];
    return undefined;
  }, source);
}

export function setPath(source: Record<string, unknown>, path: string, value: unknown): Record<string, unknown> {
  const segments = path.split(".");
  const clone: Record<string, unknown> = Array.isArray(source) ? ([...source] as unknown as Record<string, unknown>) : { ...source };
  let cursor: Record<string, unknown> = clone;
  segments.slice(0, -1).forEach((segment) => {
    const next = cursor[segment];
    cursor[segment] = next && typeof next === "object" ? (Array.isArray(next) ? [...next] : { ...next }) : {};
    cursor = cursor[segment] as Record<string, unknown>;
  });
  cursor[segments[segments.length - 1] as string] = value;
  return clone;
}

/** Breadcrumb labels for the selected block (root-first). */
export function breadcrumbLabels(blocks: ContentBlock[], id: string, labels: Record<string, string>): { id: string; label: string }[] {
  const location = findNode(blocks, id);
  if (!location) return [];
  return [...location.ancestors, location.block].map((block) => ({
    id: block.id,
    label: labels[block.type] ?? block.type,
  }));
}