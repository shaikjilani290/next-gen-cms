"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { ContentBlock } from "@yourcms/shared-types";
import { api } from "@/lib/api";
import { useEditorStore } from "@/lib/editor/store";
import { findNode } from "@/lib/editor/tree";
import type { ComponentSummary, PaletteBlock, SectionSummary } from "@/lib/types";
import { Badge, Button, Input, Select, Spinner, useToast } from "@/components/ui";
import { ComponentPreviewModal } from "@/components/component-preview-modal";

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

/* -------------------------------------------------------------- components */

/**
 * Insertion target for library inserts: inside the selected container, after
 * the selected block, or at the root end. Shared by the Components and
 * Sections tabs.
 */
function insertionTarget() {
  const store = useEditorStore.getState();
  const selectedId = store.selectedId;
  let target = { containerId: null as string | null, index: store.blocks.length };
  if (selectedId) {
    const location = findNode(store.blocks, selectedId);
    if (location) {
      const selectedMeta = store.palette.find((entry) => entry.type === location.block.type);
      if (selectedMeta?.container) {
        target = { containerId: selectedId, index: (location.block.children ?? []).length };
      } else {
        const parentId = location.ancestors.length > 0 ? location.ancestors[location.ancestors.length - 1].id : null;
        target = { containerId: parentId, index: location.index + 1 };
      }
    }
  }
  return target;
}

function statusBadge(item: ComponentSummary) {
  if (item.status === "archived") return <Badge tone="red">Archived</Badge>;
  if (item.status === "published") {
    return item.hasUnpublishedChanges ? <Badge tone="amber">Draft changes</Badge> : <Badge tone="green">Published</Badge>;
  }
  return <Badge tone="neutral">Draft</Badge>;
}

function ComponentsTab() {
  const router = useRouter();
  const { push } = useToast();
  const siteId = useEditorStore((s) => s.siteId);
  const componentMap = useEditorStore((s) => s.componentMap);
  const mediaMap = useEditorStore((s) => s.mediaMap);

  const [items, setItems] = useState<ComponentSummary[] | null>(null);
  const [search, setSearch] = useState("");
  const [mode, setMode] = useState<"linked" | "copy">("linked");
  const [tokens, setTokens] = useState<Record<string, unknown> | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ title: string; blocks: ContentBlock[] | null } | null>(null);

  const load = useCallback(() => {
    api
      .get(`/sites/${siteId}/components?pageSize=100`)
      .then((json) => setItems(json.items ?? []))
      .catch(() => setItems([]));
  }, [siteId]);

  useEffect(() => {
    load();
  }, [load]);

  // Refresh when a component is created elsewhere (inspector "Save as
  // component" dispatches this event).
  useEffect(() => {
    const onChanged = () => load();
    window.addEventListener("yourcms:components-changed", onChanged);
    return () => window.removeEventListener("yourcms:components-changed", onChanged);
  }, [load]);

  useEffect(() => {
    api
      .get(`/sites/${siteId}/theme/styles`)
      .then((styles) => {
        const light = (styles?.tokens?.light ?? styles?.tokens) as Record<string, unknown> | undefined;
        if (light && typeof light === "object") setTokens(light);
      })
      .catch(() => undefined);
  }, [siteId]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    const list = items ?? [];
    if (!query) return list;
    return list.filter(
      (item) =>
        item.name.toLowerCase().includes(query) ||
        item.category.toLowerCase().includes(query) ||
        item.tags.some((tag) => tag.toLowerCase().includes(query)),
    );
  }, [items, search]);

  async function insert(item: ComponentSummary) {
    if (item.status === "archived") {
      push("error", `"${item.name}" is archived — unarchive it in the component library first`);
      return;
    }
    const target = insertionTarget();
    if (mode === "linked") {
      useEditorStore.getState().insertRef(item.id, target);
      push("success", `Linked "${item.name}" — it follows the published component`);
      return;
    }
    let content = (componentMap[item.id]?.blocks ?? null) as ContentBlock[] | null;
    if (!content || content.length === 0) {
      setBusyId(item.id);
      try {
        const detail = await api.get(`/sites/${siteId}/components/${item.id}`);
        content = ((detail.publishedBlocks ?? detail.blocks) ?? []) as ContentBlock[];
      } catch (err: any) {
        push("error", err?.message ?? "Could not load component content");
        return;
      } finally {
        setBusyId(null);
      }
    }
    useEditorStore.getState().insertCopy(content ?? [], target);
    push("success", `Independent copy of "${item.name}" inserted`);
  }

  async function openPreview(item: ComponentSummary) {
    setPreview({ title: item.name, blocks: null });
    try {
      const detail = await api.get(`/sites/${siteId}/components/${item.id}`);
      const blocks = ((detail.publishedBlocks ?? detail.blocks) ?? []) as ContentBlock[];
      setPreview({ title: item.name, blocks });
    } catch (err: any) {
      push("error", err?.message ?? "Could not load preview");
      setPreview(null);
    }
  }

  return (
    <div className="flex h-full flex-col">
      <div className="space-y-2 border-b border-[rgb(var(--border))] p-2.5">
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search components…" className="!py-1.5 !text-xs" aria-label="Search components" />
        <div className="flex items-center justify-between gap-2">
          <div className="flex overflow-hidden rounded-md border border-[rgb(var(--border))]" role="group" aria-label="Insert mode">
            <button
              onClick={() => setMode("linked")}
              className={`px-2 py-1 text-[10px] font-semibold ${mode === "linked" ? "bg-brand-600 text-white" : "text-[rgb(var(--text-muted))] hover:bg-[rgb(var(--surface-3))]"}`}
              title="Insert a linked reference — instances follow the component's latest published version"
              aria-pressed={mode === "linked"}
            >
              Linked
            </button>
            <button
              onClick={() => setMode("copy")}
              className={`px-2 py-1 text-[10px] font-semibold ${mode === "copy" ? "bg-brand-600 text-white" : "text-[rgb(var(--text-muted))] hover:bg-[rgb(var(--surface-3))]"}`}
              title="Insert an independent copy — later component changes do not affect it"
              aria-pressed={mode === "copy"}
            >
              Copy
            </button>
          </div>
          <button
            onClick={() => router.push(`/sites/${siteId}/components`)}
            className="text-[10px] font-medium text-brand-600 hover:underline dark:text-brand-300"
          >
            Manage library →
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto scrollbar-thin p-2">
        {items === null && (
          <div className="grid place-items-center py-8">
            <Spinner className="size-5 text-brand-600" />
          </div>
        )}
        {items !== null && filtered.length === 0 && (
          <p className="px-2 py-6 text-center text-xs text-[rgb(var(--text-muted))]">
            {items.length === 0
              ? "No components yet. Select a block on the canvas and use “Save as component”, or create one in the library."
              : "No components match that search."}
          </p>
        )}
        <ul className="space-y-1.5">
          {filtered.map((item) => (
            <li key={item.id}>
              <div
                role="button"
                tabIndex={0}
                onClick={() => insert(item)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    insert(item);
                  }
                }}
                className="group cursor-pointer rounded-lg border border-[rgb(var(--border))] bg-[rgb(var(--surface))] p-2 transition-colors hover:border-brand-500"
                title={mode === "linked" ? "Insert as linked instance" : "Insert independent copy"}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-medium">{item.name}</span>
                  {busyId === item.id ? <Spinner className="size-3 shrink-0" /> : statusBadge(item)}
                </div>
                <div className="mt-1 flex items-center justify-between gap-2">
                  <span className="truncate text-[10px] capitalize text-[rgb(var(--text-muted))]">
                    {item.category} · {item.blockCount} block{item.blockCount === 1 ? "" : "s"} · used {item.usageCount}×
                  </span>
                  <span className="flex shrink-0 gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        openPreview(item);
                      }}
                      className="rounded px-1.5 py-0.5 text-[10px] text-[rgb(var(--text-muted))] hover:bg-[rgb(var(--surface-3))]"
                      aria-label={`Preview ${item.name}`}
                    >
                      Preview
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        router.push(`/sites/${siteId}/builder/component/${item.id}`);
                      }}
                      className="rounded px-1.5 py-0.5 text-[10px] text-brand-600 hover:bg-[rgb(var(--surface-3))] dark:text-brand-300"
                      aria-label={`Edit ${item.name}`}
                    >
                      Edit
                    </button>
                  </span>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </div>

      <ComponentPreviewModal
        open={preview !== null}
        onClose={() => setPreview(null)}
        title={preview?.title ?? ""}
        blocks={preview?.blocks ?? null}
        tokens={tokens}
        mediaMap={mediaMap}
        loading={preview !== null && preview.blocks === null}
      />
    </div>
  );
}

/* ---------------------------------------------------------------- sections */

function SectionsTab() {
  const { push } = useToast();
  const siteId = useEditorStore((s) => s.siteId);
  const mediaMap = useEditorStore((s) => s.mediaMap);

  const [sections, setSections] = useState<SectionSummary[] | null>(null);
  const [categories, setCategories] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [tokens, setTokens] = useState<Record<string, unknown> | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ title: string; blocks: ContentBlock[] | null } | null>(null);

  const load = useCallback(() => {
    api
      .get("/sections")
      .then((json) => {
        setSections(json.items ?? []);
        setCategories(json.categories ?? []);
      })
      .catch(() => setSections([]));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    api
      .get(`/sites/${siteId}/theme/styles`)
      .then((styles) => {
        const light = (styles?.tokens?.light ?? styles?.tokens) as Record<string, unknown> | undefined;
        if (light && typeof light === "object") setTokens(light);
      })
      .catch(() => undefined);
  }, [siteId]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return (sections ?? []).filter((section) => {
      if (category !== "all" && section.category !== category) return false;
      if (!query) return true;
      return (
        section.name.toLowerCase().includes(query) ||
        section.description.toLowerCase().includes(query) ||
        section.tags.some((tag) => tag.toLowerCase().includes(query))
      );
    });
  }, [sections, search, category]);

  async function insert(section: SectionSummary) {
    setBusyId(section.id);
    try {
      const detail = await api.get(`/sections/${section.id}`);
      const target = insertionTarget();
      useEditorStore.getState().insertCopy((detail.blocks ?? []) as ContentBlock[], target);
      push("success", `"${section.name}" inserted as an editable copy`);
    } catch (err: any) {
      push("error", err?.message ?? "Insert failed");
    } finally {
      setBusyId(null);
    }
  }

  async function openPreview(section: SectionSummary) {
    setPreview({ title: section.name, blocks: null });
    try {
      const detail = await api.get(`/sections/${section.id}`);
      setPreview({ title: section.name, blocks: (detail.blocks ?? []) as ContentBlock[] });
    } catch (err: any) {
      push("error", err?.message ?? "Could not load preview");
      setPreview(null);
    }
  }

  return (
    <div className="flex h-full flex-col">
      <div className="space-y-2 border-b border-[rgb(var(--border))] p-2.5">
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search sections…" className="!py-1.5 !text-xs" aria-label="Search sections" />
        <div className="flex items-center justify-between gap-2">
          <Select value={category} onChange={(e) => setCategory(e.target.value)} className="!w-36 !py-1 !text-[10px]" aria-label="Category filter">
            <option value="all">All categories</option>
            {categories.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </Select>
          <span className="text-right text-[9px] leading-tight text-[rgb(var(--text-muted))]">
            Inserted as editable copies
          </span>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto scrollbar-thin p-2">
        {sections === null && (
          <div className="grid place-items-center py-8">
            <Spinner className="size-5 text-brand-600" />
          </div>
        )}
        {sections !== null && filtered.length === 0 && (
          <p className="px-2 py-6 text-center text-xs text-[rgb(var(--text-muted))]">No sections match.</p>
        )}
        <ul className="space-y-1.5">
          {filtered.map((section) => (
            <li key={section.id}>
              <div
                role="button"
                tabIndex={0}
                onClick={() => insert(section)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    insert(section);
                  }
                }}
                className="group cursor-pointer rounded-lg border border-[rgb(var(--border))] bg-[rgb(var(--surface))] p-2 transition-colors hover:border-brand-500"
                title="Insert as an independent, fully editable copy"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-medium">{section.name}</span>
                  {busyId === section.id ? <Spinner className="size-3 shrink-0" /> : <Badge tone="blue">{section.category}</Badge>}
                </div>
                <p className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-[rgb(var(--text-muted))]">{section.description}</p>
                <div className="mt-1 flex items-center justify-between">
                  <span className="text-[10px] text-[rgb(var(--text-muted))]">
                    {section.blockCount} block{section.blockCount === 1 ? "" : "s"}
                  </span>
                  <span className="opacity-0 transition-opacity group-hover:opacity-100">
                    <button
                      onClick={(event) => {
                        event.stopPropagation();
                        openPreview(section);
                      }}
                      className="rounded px-1.5 py-0.5 text-[10px] text-[rgb(var(--text-muted))] hover:bg-[rgb(var(--surface-3))]"
                      aria-label={`Preview ${section.name}`}
                    >
                      Preview
                    </button>
                  </span>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </div>

      <ComponentPreviewModal
        open={preview !== null}
        onClose={() => setPreview(null)}
        title={preview?.title ?? ""}
        blocks={preview?.blocks ?? null}
        tokens={tokens}
        mediaMap={mediaMap}
        loading={preview !== null && preview.blocks === null}
      />
    </div>
  );
}

/* -------------------------------------------------------------------- shell */

export function LeftPanel() {
  const [tab, setTab] = useState<"blocks" | "sections" | "components" | "layers">("blocks");
  const blockCount = useEditorStore((s) => s.blocks.length);

  return (
    <div className="surface flex h-full w-72 shrink-0 flex-col border-r">
      <div className="flex border-b border-[rgb(var(--border))]" role="tablist" aria-label="Left panel">
        {(["blocks", "sections", "components", "layers"] as const).map((item) => (
          <button
            key={item}
            role="tab"
            aria-selected={tab === item}
            onClick={() => setTab(item)}
            className={`flex-1 px-1 py-2.5 text-[10px] font-semibold capitalize transition-colors ${
              tab === item ? "border-b-2 border-brand-600 text-brand-700 dark:text-brand-300" : "text-[rgb(var(--text-muted))] hover:text-[rgb(var(--text))]"
            }`}
          >
            {item === "blocks" ? "Blocks" : item === "sections" ? "Sections" : item === "components" ? "Components" : `Layers (${blockCount})`}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1">
        {tab === "blocks" ? <PaletteTab /> : tab === "sections" ? <SectionsTab /> : tab === "components" ? <ComponentsTab /> : <LayersTab />}
      </div>
    </div>
  );
}