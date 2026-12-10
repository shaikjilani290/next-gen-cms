"use client";

import { useMemo, useState } from "react";
import type { ContentBlock } from "@yourcms/shared-types";
import { useEditorStore } from "@/lib/editor/store";
import { findNode } from "@/lib/editor/tree";
import type { PaletteBlock } from "@/lib/types";
import { Input } from "@/components/ui";

const CATEGORY_LABELS: Record<string, string> = {
  layout: "Layout",
  text: "Text",
  media: "Media",
  navigation: "Navigation",
  forms: "Forms",
  dynamic: "Dynamic",
  composite: "Sections",
};

const CATEGORY_ORDER = ["composite", "layout", "text", "media", "navigation", "forms", "dynamic"];

function BlockGlyph({ block }: { block: PaletteBlock }) {
  // Simple deterministic visual per category instead of an icon font dependency.
  const glyphs: Record<string, string> = {
    layout: "▦",
    text: "T",
    media: "▣",
    navigation: "☰",
    forms: "☑",
    dynamic: "◈",
    composite: "▤",
  };
  return (
    <span className="grid size-8 shrink-0 place-items-center rounded-md bg-brand-600/10 text-sm font-semibold text-brand-700 dark:text-brand-300" aria-hidden>
      {glyphs[block.category] ?? "▢"}
    </span>
  );
}

function PaletteItem({ block }: { block: PaletteBlock }) {
  const setDrag = useEditorStore((s) => s.setDrag);
  const addBlock = useEditorStore((s) => s.addBlock);

  function addToSelection() {
    const store = useEditorStore.getState();
    const selectedId = store.selectedId;
    let target = { containerId: null as string | null, index: store.blocks.length };
    if (selectedId) {
      const location = findNode(store.blocks, selectedId);
      if (location) {
        const selectedMeta = store.palette.find((entry) => entry.type === location.block.type);
        if (selectedMeta?.container) {
          // The selected block is a container: append inside it.
          target = { containerId: selectedId, index: (location.block.children ?? []).length };
        } else {
          // Otherwise insert as the next sibling at the same level.
          const parentId = location.ancestors.length > 0 ? location.ancestors[location.ancestors.length - 1].id : null;
          target = { containerId: parentId, index: location.index + 1 };
        }
      }
    }
    addBlock(block.type, target);
  }

  return (
    <div
      draggable
      onDragStart={(event) => {
        event.dataTransfer.setData("application/x-yc-new", block.type);
        event.dataTransfer.effectAllowed = "copy";
        setDrag({ kind: "new", blockType: block.type });
      }}
      onDragEnd={() => {
        const store = useEditorStore.getState();
        store.setDrag(null);
        store.setDropTarget(null);
      }}
      onDoubleClick={addToSelection}
      className="group flex cursor-grab items-center gap-2.5 rounded-lg border border-[rgb(var(--border))] bg-[rgb(var(--surface))] p-2 transition-colors hover:border-brand-500 active:cursor-grabbing"
      title={`${block.label} — drag to the canvas, double-click to add after selection`}
      role="button"
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          addToSelection();
        }
      }}
    >
      <BlockGlyph block={block} />
      <div className="min-w-0">
        <p className="truncate text-xs font-medium">{block.label}</p>
        <p className="truncate text-[10px] text-[rgb(var(--text-muted))]">{block.description}</p>
      </div>
    </div>
  );
}

function PaletteTab() {
  const palette = useEditorStore((s) => s.palette);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<string>("all");

  const grouped = useMemo(() => {
    const query = search.trim().toLowerCase();
    const filtered = palette.filter((block) => {
      if (category !== "all" && block.category !== category) return false;
      if (!query) return true;
      return (
        block.label.toLowerCase().includes(query) ||
        block.type.toLowerCase().includes(query) ||
        block.tags.some((tag) => tag.toLowerCase().includes(query))
      );
    });
    const map = new Map<string, PaletteBlock[]>();
    for (const block of filtered) {
      const list = map.get(block.category) ?? [];
      list.push(block);
      map.set(block.category, list);
    }
    return [...map.entries()].sort((a, b) => CATEGORY_ORDER.indexOf(a[0]) - CATEGORY_ORDER.indexOf(b[0]));
  }, [palette, search, category]);

  return (
    <div className="flex h-full flex-col">
      <div className="space-y-2 p-3">
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search blocks…" className="!py-1.5 !text-xs" aria-label="Search blocks" />
        <div className="flex flex-wrap gap-1">
          <button
            onClick={() => setCategory("all")}
            className={`rounded-full px-2.5 py-1 text-[10px] font-medium ${category === "all" ? "bg-brand-600 text-white" : "bg-[rgb(var(--surface-3))] text-[rgb(var(--text-muted))] hover:text-[rgb(var(--text))]"}`}
          >
            All
          </button>
          {CATEGORY_ORDER.filter((item) => palette.some((block) => block.category === item)).map((item) => (
            <button
              key={item}
              onClick={() => setCategory(item)}
              className={`rounded-full px-2.5 py-1 text-[10px] font-medium ${category === item ? "bg-brand-600 text-white" : "bg-[rgb(var(--surface-3))] text-[rgb(var(--text-muted))] hover:text-[rgb(var(--text))]"}`}
            >
              {CATEGORY_LABELS[item] ?? item}
            </button>
          ))}
        </div>
      </div>
      <div className="flex-1 overflow-y-auto scrollbar-thin px-3 pb-3">
        {grouped.length === 0 && <p className="py-6 text-center text-xs text-[rgb(var(--text-muted))]">No blocks match.</p>}
        {grouped.map(([group, items]) => (
          <div key={group} className="mb-3">
            <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[rgb(var(--text-muted))]">{CATEGORY_LABELS[group] ?? group}</p>
            <div className="grid grid-cols-2 gap-1.5">
              {items.map((block) => (
                <PaletteItem key={block.type} block={block} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------- layers */

function LayerRow({ block, depth }: { block: ContentBlock; depth: number }) {
  const selectedId = useEditorStore((s) => s.selectedId);
  const hoveredId = useEditorStore((s) => s.hoveredId);
  const palette = useEditorStore((s) => s.palette);
  const [collapsed, setCollapsed] = useState(false);
  const select = useEditorStore((s) => s.select);
  const hover = useEditorStore((s) => s.hover);
  const moveBlockTo = useEditorStore((s) => s.moveBlockTo);
  const blocks = useEditorStore((s) => s.blocks);

  const label = palette.find((entry) => entry.type === block.type)?.label ?? block.type;
  const isSelected = selectedId === block.id;
  const isHovered = hoveredId === block.id;
  const hasChildren = (block.children ?? []).length > 0;

  const location = findNode(blocks, block.id);
  const containerId = location && location.ancestors.length > 0 ? location.ancestors[location.ancestors.length - 1].id : null;

  function move(direction: -1 | 1) {
    if (!location) return;
    const list = location.list;
    const targetIndex = location.index + direction;
    if (targetIndex < 0 || targetIndex >= list.length) return;
    moveBlockTo(block.id, { containerId, index: targetIndex });
  }

  return (
    <div>
      <div
        className={`group flex cursor-pointer items-center gap-1 rounded-md py-1 pr-1 text-xs transition-colors ${
          isSelected ? "bg-brand-600/15 font-medium text-brand-700 dark:text-brand-300" : isHovered ? "bg-[rgb(var(--surface-3))]" : "hover:bg-[rgb(var(--surface-3))]"
        }`}
        style={{ paddingLeft: `${depth * 14 + 6}px` }}
        onClick={() => select(block.id)}
        onMouseEnter={() => hover(block.id)}
        onMouseLeave={() => hover(null)}
      >
        {hasChildren ? (
          <button
            onClick={(event) => {
              event.stopPropagation();
              setCollapsed((value) => !value);
            }}
            className="grid size-4 shrink-0 place-items-center rounded text-[9px] text-[rgb(var(--text-muted))] hover:bg-[rgb(var(--border))]"
            aria-label={collapsed ? "Expand" : "Collapse"}
          >
            {collapsed ? "▸" : "▾"}
          </button>
        ) : (
          <span className="size-4 shrink-0" />
        )}
        <span className="min-w-0 flex-1 truncate">{label}</span>
        <span className="hidden shrink-0 gap-0.5 group-hover:flex">
          <button onClick={(event) => { event.stopPropagation(); move(-1); }} className="rounded px-1 text-[10px] text-[rgb(var(--text-muted))] hover:bg-[rgb(var(--border))]" aria-label="Move up" title="Move up">
            ↑
          </button>
          <button onClick={(event) => { event.stopPropagation(); move(1); }} className="rounded px-1 text-[10px] text-[rgb(var(--text-muted))] hover:bg-[rgb(var(--border))]" aria-label="Move down" title="Move down">
            ↓
          </button>
        </span>
      </div>
      {!collapsed &&
        hasChildren &&
        (block.children ?? []).map((child) => <LayerRow key={child.id} block={child} depth={depth + 1} />)}
    </div>
  );
}

function LayersTab() {
  const blocks = useEditorStore((s) => s.blocks);
  return (
    <div className="h-full overflow-y-auto scrollbar-thin p-2">
      {blocks.length === 0 && <p className="py-6 text-center text-xs text-[rgb(var(--text-muted))]">This page has no blocks yet.</p>}
      {blocks.map((block) => (
        <LayerRow key={block.id} block={block} depth={0} />
      ))}
    </div>
  );
}

/* -------------------------------------------------------------------- shell */

export function LeftPanel() {
  const [tab, setTab] = useState<"blocks" | "layers">("blocks");
  const blockCount = useEditorStore((s) => s.blocks.length);

  return (
    <div className="surface flex h-full w-72 shrink-0 flex-col border-r">
      <div className="flex border-b border-[rgb(var(--border))]" role="tablist" aria-label="Left panel">
        {(["blocks", "layers"] as const).map((item) => (
          <button
            key={item}
            role="tab"
            aria-selected={tab === item}
            onClick={() => setTab(item)}
            className={`flex-1 px-3 py-2.5 text-xs font-semibold capitalize transition-colors ${
              tab === item ? "border-b-2 border-brand-600 text-brand-700 dark:text-brand-300" : "text-[rgb(var(--text-muted))] hover:text-[rgb(var(--text))]"
            }`}
          >
            {item === "blocks" ? "Block library" : `Layers (${blockCount})`}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1">{tab === "blocks" ? <PaletteTab /> : <LayersTab />}</div>
    </div>
  );
}