"use client";

import { create } from "zustand";
import type { AnimationConfig, ContentBlock, PageSettings, StyleValues } from "@yourcms/shared-types";
import type { PaletteBlock, PublishedComponentEntry } from "@/lib/types";
import {
  breadcrumbLabels,
  findNode,
  getPath,
  insertBlock,
  isDescendant,
  moveBlock,
  newBlockId,
  reid,
  removeBlock,
  setPath,
  updateBlock,
} from "./tree";

export type Breakpoint = "desktop" | "tablet" | "mobile";
export type SaveState = "saved" | "unsaved" | "saving" | "error" | "conflict";

export interface DropTarget {
  containerId: string | null;
  index: number;
  /** Visual hint: line above/below a block, or a box around a container. */
  mode: "before" | "after" | "inside";
  /** Id of the block the hint is anchored to (null when inside root). */
  anchorId: string | null;
}

export interface DragPayload {
  kind: "new" | "move";
  blockType?: string;
  blockId?: string;
}

interface Snapshot {
  blocks: ContentBlock[];
  settings: PageSettings;
}

const MAX_HISTORY = 100;
const HISTORY_COALESCE_MS = 900;

export interface MediaEntry {
  url: string;
  alt?: string | null;
  width?: number | null;
  height?: number | null;
}

interface EditorStore extends Snapshot {
  // identity
  siteId: string;
  pageId: string;
  pageTitle: string;
  pageSlug: string;
  version: number;
  pageStatus: string;
  isHomepage: boolean;

  // ui state (never persisted)
  selectedId: string | null;
  hoveredId: string | null;
  breakpoint: Breakpoint;
  zoom: number;
  drag: DragPayload | null;
  dropTarget: DropTarget | null;
  clipboard: ContentBlock | null;
  inlineEditId: string | null;

  // save state
  dirty: boolean;
  saveState: SaveState;
  lastSavedAt: number | null;
  lastError: string | null;
  conflict: { expected: number; actual: number } | null;

  // reference data
  palette: PaletteBlock[];
  mediaMap: Record<string, MediaEntry>;
  layouts: string[];
  /** Published reusable-component content for canvas hydration (ADR-020). */
  componentMap: Record<string, PublishedComponentEntry>;

  // history
  past: Snapshot[];
  future: Snapshot[];
  lastHistoryKey: string | null;
  lastHistoryAt: number;

  // actions
  load: (input: {
    siteId: string;
    pageId: string;
    pageTitle: string;
    pageSlug: string;
    version: number;
    pageStatus: string;
    isHomepage: boolean;
    blocks: ContentBlock[];
    settings: PageSettings;
  }) => void;
  setPalette: (palette: PaletteBlock[]) => void;
  setMediaMap: (mediaMap: Record<string, MediaEntry>) => void;
  setLayouts: (layouts: string[]) => void;
  setComponentMap: (componentMap: Record<string, PublishedComponentEntry>) => void;

  select: (id: string | null) => void;
  hover: (id: string | null) => void;
  setBreakpoint: (breakpoint: Breakpoint) => void;
  setZoom: (zoom: number) => void;
  setDrag: (drag: DragPayload | null) => void;
  setDropTarget: (target: DropTarget | null) => void;
  setInlineEdit: (id: string | null) => void;

  updateSettings: (patch: Partial<PageSettings>, historyKey?: string) => void;
  addBlock: (type: string, target: { containerId: string | null; index: number }) => string | null;
  insertRef: (componentId: string, target: { containerId: string | null; index: number }) => string;
  insertCopy: (sourceBlocks: ContentBlock[], target: { containerId: string | null; index: number }) => void;
  detachRef: (id: string, contentBlocks: ContentBlock[]) => void;
  moveBlockTo: (id: string, target: { containerId: string | null; index: number }) => boolean;
  removeSelected: () => void;
  removeBlockById: (id: string) => void;
  duplicateSelected: () => void;
  copySelected: () => void;
  paste: () => void;
  updateProp: (id: string, path: string, value: unknown, historyKey?: string) => void;
  updateRepeaterItem: (id: string, path: string, value: unknown, historyKey?: string) => void;
  setLocked: (id: string, locked: boolean) => void;
  updateStyles: (id: string, patch: Partial<StyleValues> | null, breakpoint?: "base" | "tablet" | "mobile") => void;
  setHideOn: (id: string, breakpoint: "tablet" | "mobile", hidden: boolean) => void;
  updateAnimation: (id: string, patch: Partial<AnimationConfig> | null) => void;

  undo: () => void;
  redo: () => void;

  beginSave: () => void;
  markSaved: (version: number, pageTitle?: string) => void;
  failSave: (message: string) => void;
  setConflict: (conflict: { expected: number; actual: number } | null) => void;
  resetConflict: () => void;
}

function defaultSettings(): PageSettings {
  return { title: "", layout: "standard" };
}

export const useEditorStore = create<EditorStore>((set, get) => {
  /** Apply a document mutation with history + dirty marking. */
  function commit(
    mutator: (state: Pick<EditorStore, "blocks" | "settings">) => Partial<Snapshot>,
    historyKey?: string,
  ) {
    const state = get();
    const now = Date.now();
    const coalesce = historyKey !== undefined && state.lastHistoryKey === historyKey && now - state.lastHistoryAt < HISTORY_COALESCE_MS;
    const past = coalesce ? state.past : [...state.past, { blocks: state.blocks, settings: state.settings }].slice(-MAX_HISTORY);
    const next = mutator(state);
    set({
      ...next,
      past,
      future: [],
      dirty: true,
      saveState: state.saveState === "conflict" ? "conflict" : "unsaved",
      lastHistoryKey: historyKey ?? null,
      lastHistoryAt: now,
    });
  }

  return {
    blocks: [],
    settings: defaultSettings(),
    siteId: "",
    pageId: "",
    pageTitle: "",
    pageSlug: "",
    version: 0,
    pageStatus: "draft",
    isHomepage: false,

    selectedId: null,
    hoveredId: null,
    breakpoint: "desktop",
    zoom: 1,
    drag: null,
    dropTarget: null,
    clipboard: null,
    inlineEditId: null,

    dirty: false,
    saveState: "saved",
    lastSavedAt: null,
    lastError: null,
    conflict: null,

    palette: [],
    mediaMap: {},
    layouts: ["standard", "wide"],
    componentMap: {},

    past: [],
    future: [],
    lastHistoryKey: null,
    lastHistoryAt: 0,

    load(input) {
      set({
        ...input,
        selectedId: null,
        hoveredId: null,
        dirty: false,
        saveState: "saved",
        lastSavedAt: Date.now(),
        lastError: null,
        conflict: null,
        past: [],
        future: [],
        inlineEditId: null,
      });
    },
    setPalette: (palette) => set({ palette }),
    setMediaMap: (mediaMap) => set({ mediaMap }),
    setLayouts: (layouts) => set({ layouts: layouts.length > 0 ? layouts : get().layouts }),
    setComponentMap: (componentMap) => set({ componentMap }),

    select: (id) => set({ selectedId: id }),
    hover: (id) => {
      if (get().hoveredId !== id) set({ hoveredId: id });
    },
    setBreakpoint: (breakpoint) => set({ breakpoint }),
    setZoom: (zoom) => set({ zoom: Math.min(1.5, Math.max(0.4, zoom)) }),
    setDrag: (drag) => set({ drag, dropTarget: drag ? get().dropTarget : null }),
    setDropTarget: (dropTarget) => set({ dropTarget }),
    setInlineEdit: (id) => set({ inlineEditId: id }),

    updateSettings: (patch, historyKey) =>
      commit((state) => ({ settings: { ...state.settings, ...patch } }), historyKey ?? "settings"),

    addBlock(type, target) {
      const state = get();
      const definition = state.palette.find((block) => block.type === type);
      if (!definition) return null;
      // Block-level defaults first, then any field-level default for keys the
      // block defaults do not cover (e.g. heading text placeholder), so a new
      // block always renders visible content instead of an empty shell.
      const props = JSON.parse(JSON.stringify(definition.defaults ?? {})) as Record<string, unknown>;
      for (const field of definition.props ?? []) {
        if (field.default === undefined) continue;
        if (getPath(props, field.key) === undefined) props[field.key] = field.default;
      }
      const block: ContentBlock = {
        id: newBlockId(type),
        type,
        version: definition.version,
        props,
        children: definition.container ? [] : undefined,
      };
      commit(() => ({ blocks: insertBlock(state.blocks, target, block) }));
      set({ selectedId: block.id });
      return block.id;
    },

    /** Insert a linked component reference (resolves published content at render). */
    insertRef(componentId, target) {
      const state = get();
      const definition = state.palette.find((block) => block.type === "component-ref");
      const block: ContentBlock = {
        id: newBlockId("component-ref"),
        type: "component-ref",
        version: definition?.version ?? 1,
        props: { componentId },
      };
      commit(() => ({ blocks: insertBlock(state.blocks, target, block) }));
      set({ selectedId: block.id });
      return block.id;
    },

    /** Insert an independent copy of component content (fresh ids per block). */
    insertCopy(sourceBlocks, target) {
      const state = get();
      const copies = (sourceBlocks ?? []).map((block) => reid(block as ContentBlock));
      if (copies.length === 0) return;
      commit(() => {
        let blocks = state.blocks;
        let index = target.index;
        for (const copy of copies) {
          blocks = insertBlock(blocks, { containerId: target.containerId, index }, copy);
          index += 1;
        }
        return { blocks };
      });
      set({ selectedId: copies[copies.length - 1].id });
    },

    /** Detach a linked reference: replace it in place with an expanded copy. */
    detachRef(id, contentBlocks) {
      const state = get();
      const location = findNode(state.blocks, id);
      if (!location) return;
      const copies = (contentBlocks ?? []).map((block) => reid(block as ContentBlock));
      const containerId = location.ancestors.length > 0 ? location.ancestors[location.ancestors.length - 1].id : null;
      const index = location.index;
      commit(() => {
        let blocks = removeBlock(state.blocks, id);
        let cursor = index;
        for (const copy of copies) {
          blocks = insertBlock(blocks, { containerId, index: cursor }, copy);
          cursor += 1;
        }
        return { blocks };
      });
      set({ selectedId: copies.length > 0 ? copies[0].id : null });
    },

    moveBlockTo(id, target) {
      const state = get();
      if (!findNode(state.blocks, id)) return false;
      if (target.containerId !== null && (target.containerId === id || isDescendant(state.blocks, id, target.containerId))) return false;
      commit(() => ({ blocks: moveBlock(state.blocks, id, target) }));
      return true;
    },

    removeSelected() {
      const { selectedId } = get();
      if (selectedId) get().removeBlockById(selectedId);
    },

    removeBlockById(id) {
      const state = get();
      const location = findNode(state.blocks, id);
      if (!location) return;
      // The root document always keeps at least the current structure; removing
      // the last block is allowed (empty page) but the homepage page itself is
      // protected server-side.
      commit(() => ({ blocks: removeBlock(state.blocks, id) }));
      if (state.selectedId === id) set({ selectedId: null });
      if (state.hoveredId === id) set({ hoveredId: null });
    },

    duplicateSelected() {
      const state = get();
      const id = state.selectedId;
      if (!id) return;
      const location = findNode(state.blocks, id);
      if (!location) return;
      const clone = reid(location.block);
      commit(() => ({
        blocks: insertBlock(state.blocks, { containerId: location.list === state.blocks ? null : findParentId(state.blocks, id), index: location.index + 1 }, clone),
      }));
      set({ selectedId: clone.id });
    },

    copySelected() {
      const state = get();
      const id = state.selectedId;
      if (!id) return;
      const location = findNode(state.blocks, id);
      if (!location) return;
      set({ clipboard: location.block });
    },

    paste() {
      const state = get();
      if (!state.clipboard) return;
      const clone = reid(state.clipboard);
      // Paste after the selection when there is one, otherwise at the root end.
      let target = { containerId: null as string | null, index: state.blocks.length };
      if (state.selectedId) {
        const location = findNode(state.blocks, state.selectedId);
        if (location) {
          target = { containerId: location.list === state.blocks ? null : findParentId(state.blocks, location.block.id), index: location.index + 1 };
        }
      }
      commit(() => ({ blocks: insertBlock(state.blocks, target, clone) }));
      set({ selectedId: clone.id });
    },

    updateProp(id, path, value, historyKey) {
      commit(
        (state) => ({
          blocks: updateBlock(state.blocks, id, (block) => ({ ...block, props: setPath(block.props ?? {}, path, value) })),
        }),
        historyKey ?? `${id}:${path}`,
      );
    },

    updateRepeaterItem(id, path, value, historyKey) {
      get().updateProp(id, path, value, historyKey);
    },

    setLocked(id, locked) {
      commit((state) => ({
        blocks: updateBlock(state.blocks, id, (block) => ({ ...block, locked: locked || undefined })),
      }), `${id}:locked`);
    },

    updateStyles(id, patch, breakpoint = "base") {
      commit((state) => ({
        blocks: updateBlock(state.blocks, id, (block) => {
          if (breakpoint === "base") {
            const styles = { ...(block.styles ?? {}) };
            if (patch === null) {
              // clear: remove keys that were undefined in patch
              for (const key of Object.keys(styles)) styles[key as keyof StyleValues] = undefined;
              return { ...block, styles: pruneUndefined(styles) };
            }
            return { ...block, styles: { ...styles, ...patch } };
          }
          const responsive = { ...(block.responsive ?? {}) };
          const current = { ...((responsive[breakpoint] as StyleValues | undefined) ?? {}) };
          if (patch === null) {
            for (const key of Object.keys(current)) current[key as keyof StyleValues] = undefined;
            responsive[breakpoint] = pruneUndefined(current);
          } else {
            responsive[breakpoint] = { ...current, ...patch };
          }
          return { ...block, responsive };
        }),
      }), `${id}:styles:${breakpoint}`);
    },

    setHideOn(id, breakpoint, hidden) {
      commit((state) => ({
        blocks: updateBlock(state.blocks, id, (block) => {
          const responsive = { ...(block.responsive ?? {}) };
          const hideOn = new Set(responsive.hideOn ?? []);
          if (hidden) hideOn.add(breakpoint);
          else hideOn.delete(breakpoint);
          responsive.hideOn = [...hideOn];
          return { ...block, responsive: hideOn.size > 0 ? responsive : { ...responsive, hideOn: undefined } };
        }),
      }), `${id}:hide:${breakpoint}`);
    },

    updateAnimation(id, patch) {
      commit((state) => ({
        blocks: updateBlock(state.blocks, id, (block) => {
          if (patch === null) return { ...block, animation: undefined };
          const animation = { ...(block.animation ?? {}), ...patch };
          // An empty config (no preset, no trigger) is stored as undefined.
          if (!animation.preset && !animation.trigger && animation.duration === undefined) {
            return { ...block, animation: undefined };
          }
          return { ...block, animation };
        }),
      }), `${id}:animation`);
    },

    undo() {
      const state = get();
      const previous = state.past[state.past.length - 1];
      if (!previous) return;
      set({
        blocks: previous.blocks,
        settings: previous.settings,
        past: state.past.slice(0, -1),
        future: [{ blocks: state.blocks, settings: state.settings }, ...state.future].slice(0, MAX_HISTORY),
        dirty: true,
        saveState: state.saveState === "conflict" ? "conflict" : "unsaved",
        lastHistoryKey: null,
        selectedId: previous.blocks.some((block) => block.id === state.selectedId) || containsId(previous.blocks, state.selectedId)
          ? state.selectedId
          : null,
      });
    },

    redo() {
      const state = get();
      const next = state.future[0];
      if (!next) return;
      set({
        blocks: next.blocks,
        settings: next.settings,
        past: [...state.past, { blocks: state.blocks, settings: state.settings }].slice(-MAX_HISTORY),
        future: state.future.slice(1),
        dirty: true,
        saveState: state.saveState === "conflict" ? "conflict" : "unsaved",
        lastHistoryKey: null,
      });
    },

    beginSave() {
      set({ saveState: "saving", lastError: null });
    },
    markSaved(version, pageTitle) {
      set({
        version,
        saveState: "saved",
        dirty: false,
        lastSavedAt: Date.now(),
        conflict: null,
        lastError: null,
        ...(pageTitle ? { pageTitle } : {}),
      });
    },
    failSave(message) {
      set({ saveState: "error", lastError: message, dirty: true });
    },
    setConflict(conflict) {
      set({ conflict, saveState: conflict ? "conflict" : "unsaved" });
    },
    resetConflict() {
      set({ conflict: null, saveState: get().dirty ? "unsaved" : "saved" });
    },
  };
});

function containsId(blocks: ContentBlock[], id: string | null): boolean {
  if (!id) return false;
  return findNode(blocks, id) !== null;
}

function findParentId(blocks: ContentBlock[], id: string): string | null {
  const location = findNode(blocks, id);
  if (!location) return null;
  if (location.ancestors.length === 0) return null;
  return location.ancestors[location.ancestors.length - 1].id;
}

function pruneUndefined<T extends Record<string, unknown>>(value: T): T {
  const result: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (entry !== undefined) result[key] = entry;
  }
  return result as T;
}

/** Convenience selectors used by components. */
export function useSelectedBlock(): ContentBlock | null {
  const { blocks, selectedId } = useEditorStore();
  if (!selectedId) return null;
  return findNode(blocks, selectedId)?.block ?? null;
}

export function useBreadcrumbLabels(): { id: string; label: string }[] {
  const { blocks, selectedId, palette } = useEditorStore();
  if (!selectedId) return [];
  const labels: Record<string, string> = {};
  for (const block of palette) labels[block.type] = block.label;
  return breadcrumbLabels(blocks, selectedId, labels);
}