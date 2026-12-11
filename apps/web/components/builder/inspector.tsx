"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { AnimationConfig, ContentBlock, StyleValues } from "@yourcms/shared-types";
import { api } from "@/lib/api";
import { useEditorStore } from "@/lib/editor/store";
import { getPath } from "@/lib/editor/tree";
import { MediaPicker } from "@/components/media-picker";
import { Badge, Button, Field, Input, Modal, Select, Textarea, Toggle, useToast } from "@/components/ui";
import type { BlockPropField, BuilderScope, CollectionSummary, ComponentDetail, FormSummary, PaletteBlock } from "@/lib/types";

/* ---------------------------------------------------------------- controls */

function usePropControl(block: ContentBlock, field: BlockPropField, depth = 0) {
  const updateProp = useEditorStore((s) => s.updateProp);
  const value = getPath((block.props ?? {}) as Record<string, unknown>, field.key);
  const set = (next: unknown) => updateProp(block.id, field.key, next);

  switch (field.type) {
    case "boolean":
      return <Toggle checked={Boolean(value)} onChange={set} label={field.label} />;
    case "number":
      return (
        <Input
          type="number"
          value={value === undefined || value === null ? "" : String(value)}
          min={field.min}
          max={field.max}
          step={field.step}
          onChange={(e) => set(e.target.value === "" ? undefined : Number(e.target.value))}
        />
      );
    case "select":
      return (
        <Select value={value === undefined || value === null ? "" : String(value)} onChange={(e) => set(e.target.value)}>
          <option value="">—</option>
          {(field.options ?? []).map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>
      );
    case "color":
      return (
        <div className="flex items-center gap-2">
          <input
            type="color"
            value={typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : "#000000"}
            onChange={(e) => set(e.target.value)}
            className="h-8 w-10 cursor-pointer rounded border border-[rgb(var(--border))] bg-transparent"
            aria-label={`${field.label} color picker`}
          />
          <Input value={value === undefined || value === null ? "" : String(value)} onChange={(e) => set(e.target.value)} placeholder="#2563eb" className="font-mono !text-xs" />
        </div>
      );
    case "textarea":
    case "richtext":
      return <Textarea value={value === undefined || value === null ? "" : String(value)} onChange={(e) => set(e.target.value)} rows={depth > 0 ? 2 : 3} />;
    case "media":
      return <MediaField block={block} field={field} value={value} set={set} />;
    case "repeater":
      return <RepeaterField block={block} field={field} value={value} depth={depth} />;
    case "date":
      return <Input type="date" value={typeof value === "string" ? value.slice(0, 10) : ""} onChange={(e) => set(e.target.value)} />;
    case "form":
      return <FormPickerField value={value} set={set} />;
    case "collection":
      return <CollectionPickerField value={value} set={set} />;
    case "url":
    case "icon":
    case "text":
    default:
      return (
        <Input
          value={value === undefined || value === null ? "" : String(value)}
          onChange={(e) => set(e.target.value)}
          placeholder={field.placeholder}
          type={field.type === "url" ? "url" : "text"}
        />
      );
  }
}

/**
 * Form picker for the form block's formId prop: lists the site's forms with
 * status suffixes and warns when the selected form is not published (the page
 * canvas shows a placeholder until it is).
 */
function FormPickerField({ value, set }: { value: unknown; set: (next: unknown) => void }) {
  const siteId = useEditorStore((s) => s.siteId);
  const [forms, setForms] = useState<FormSummary[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(() => {
    setRefreshing(true);
    api
      .get(`/sites/${siteId}/forms?pageSize=100`)
      .then((json) => setForms((json.items ?? []) as FormSummary[]))
      .catch(() => setForms([]))
      .finally(() => setRefreshing(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [siteId]);

  useEffect(() => {
    load();
  }, [load]);

  const formId = typeof value === "string" ? value : "";
  const selected = forms?.find((form) => form.id === formId);

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1.5">
        <Select
          value={formId}
          onChange={(e) => set(e.target.value || undefined)}
          className="flex-1 !py-1.5 !text-xs"
          aria-label="Form"
        >
          <option value="">— None —</option>
          {(forms ?? []).map((form) => (
            <option key={form.id} value={form.id}>
              {form.name}
              {form.status === "published" ? "" : ` (${form.status})`}
            </option>
          ))}
        </Select>
        <button
          onClick={load}
          disabled={refreshing}
          className="rounded border border-[rgb(var(--border))] px-2 py-1.5 text-[10px] text-[rgb(var(--text-muted))] hover:bg-[rgb(var(--surface-3))] disabled:opacity-50"
          title="Refresh form list"
          aria-label="Refresh form list"
        >
          {refreshing ? "…" : "↻"}
        </button>
      </div>
      {selected && selected.status !== "published" && (
        <p className="text-[10px] leading-snug text-amber-600 dark:text-amber-400">
          {selected.status === "archived"
            ? "This form is archived — published pages show a “no longer accepting submissions” notice."
            : "This form is not published — published pages show a placeholder until you publish it."}
        </p>
      )}
      {forms !== null && forms.length === 0 && (
        <p className="text-[10px] text-[rgb(var(--text-muted))]">
          No forms yet — create one under Websites → Forms.
        </p>
      )}
    </div>
  );
}

function CollectionPickerField({ value, set }: { value: unknown; set: (next: unknown) => void }) {
  const siteId = useEditorStore((s) => s.siteId);
  const [collections, setCollections] = useState<CollectionSummary[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(() => {
    setRefreshing(true);
    api
      .get(`/sites/${siteId}/collections?pageSize=100`)
      .then((json) => setCollections((json.items ?? []) as CollectionSummary[]))
      .catch(() => setCollections([]))
      .finally(() => setRefreshing(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [siteId]);

  useEffect(() => {
    load();
  }, [load]);

  const collectionId = typeof value === "string" ? value : "";
  const selected = collections?.find((collection) => collection.id === collectionId);

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1.5">
        <Select
          value={collectionId}
          onChange={(e) => set(e.target.value || undefined)}
          className="flex-1 !py-1.5 !text-xs"
          aria-label="Collection"
        >
          <option value="">— None —</option>
          {(collections ?? []).map((collection) => (
            <option key={collection.id} value={collection.id}>
              {collection.name} ({collection.publishedCount} published)
            </option>
          ))}
        </Select>
        <button
          onClick={load}
          disabled={refreshing}
          className="rounded border border-[rgb(var(--border))] px-2 py-1.5 text-[10px] text-[rgb(var(--text-muted))] hover:bg-[rgb(var(--surface-3))] disabled:opacity-50"
          title="Refresh collection list"
          aria-label="Refresh collection list"
        >
          {refreshing ? "…" : "↻"}
        </button>
      </div>
      {selected && selected.publishedCount === 0 && (
        <p className="text-[10px] leading-snug text-amber-600 dark:text-amber-400">
          No published entries yet — the block shows its empty message until you publish one.
        </p>
      )}
      {collections !== null && collections.length === 0 && (
        <p className="text-[10px] text-[rgb(var(--text-muted))]">
          No collections yet — create one under Websites → Collections.
        </p>
      )}
    </div>
  );
}

function MediaField({ block, field, value, set }: { block: ContentBlock; field: BlockPropField; value: unknown; set: (next: unknown) => void }) {
  const siteId = useEditorStore((s) => s.siteId);
  const mediaMap = useEditorStore((s) => s.mediaMap);
  const [pickerOpen, setPickerOpen] = useState(false);
  const mediaId = typeof value === "string" ? value : "";
  const entry = mediaId ? mediaMap[mediaId] : null;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2">
        {entry ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={entry.url} alt="" className="size-10 rounded border border-[rgb(var(--border))] object-cover" />
        ) : (
          <div className="grid size-10 place-items-center rounded border border-dashed border-[rgb(var(--border))] text-[10px] text-[rgb(var(--text-muted))]">none</div>
        )}
        <div className="flex gap-1.5">
          <Button className="!px-2 !py-1 text-[11px]" onClick={() => setPickerOpen(true)}>
            {entry ? "Replace" : "Select"}
          </Button>
          {entry && (
            <Button className="!px-2 !py-1 text-[11px] !text-red-600 dark:!text-red-400" onClick={() => set(undefined)}>
              Clear
            </Button>
          )}
        </div>
      </div>
      {block && (
        <MediaPicker
          siteId={siteId}
          open={pickerOpen}
          onClose={() => setPickerOpen(false)}
          onSelect={(file) => set(file.id)}
        />
      )}
    </div>
  );
}

function RepeaterField({ block, field, value, depth }: { block: ContentBlock; field: BlockPropField; value: unknown; depth: number }) {
  const updateProp = useEditorStore((s) => s.updateProp);
  const items = Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
  const maxItems = field.maxItems ?? 24;

  const setItems = (next: Record<string, unknown>[]) => updateProp(block.id, field.key, next, `${block.id}:${field.key}:repeater`);

  function updateItem(index: number, itemField: BlockPropField, itemValue: unknown) {
    const next = items.map((item, itemIndex) => (itemIndex === index ? { ...item, [itemField.key]: itemValue } : item));
    setItems(next);
  }

  function moveItem(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    [next[index], next[target]] = [next[target], next[index]];
    setItems(next);
  }

  return (
    <div className="space-y-2">
      {items.length === 0 && <p className="rounded-md border border-dashed border-[rgb(var(--border))] px-2 py-3 text-center text-[11px] text-[rgb(var(--text-muted))]">No items yet</p>}
      {items.map((item, index) => (
        <div key={index} className="space-y-2 rounded-lg border border-[rgb(var(--border))] bg-[rgb(var(--surface-2))] p-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[rgb(var(--text-muted))]">Item {index + 1}</span>
            <span className="flex gap-1">
              <button onClick={() => moveItem(index, -1)} className="rounded px-1 text-[10px] text-[rgb(var(--text-muted))] hover:bg-[rgb(var(--surface-3))]" aria-label="Move item up">↑</button>
              <button onClick={() => moveItem(index, 1)} className="rounded px-1 text-[10px] text-[rgb(var(--text-muted))] hover:bg-[rgb(var(--surface-3))]" aria-label="Move item down">↓</button>
              <button
                onClick={() => setItems(items.filter((_, itemIndex) => itemIndex !== index))}
                className="rounded px-1 text-[10px] text-red-500 hover:bg-red-500/10"
                aria-label="Remove item"
              >
                ✕
              </button>
            </span>
          </div>
          {(field.itemFields ?? []).map((itemField) => (
            <div key={itemField.key} className={depth > 0 ? "" : "space-y-1"}>
              <span className="mb-1 block text-[11px] font-medium text-[rgb(var(--text-muted))]">{itemField.label}</span>
              <ItemControl block={block} field={field} itemField={itemField} item={item} index={index} onUpdate={updateItem} />
            </div>
          ))}
        </div>
      ))}
      {items.length < maxItems && (
        <Button
          className="w-full !py-1.5 text-[11px]"
          onClick={() => {
            const blank: Record<string, unknown> = {};
            for (const itemField of field.itemFields ?? []) {
              if (itemField.default !== undefined) blank[itemField.key] = itemField.default;
              else if (itemField.type === "boolean") blank[itemField.key] = false;
              else blank[itemField.key] = "";
            }
            setItems([...items, blank]);
          }}
        >
          + Add item
        </Button>
      )}
    </div>
  );
}

function ItemControl({
  block,
  field,
  itemField,
  item,
  index,
  onUpdate,
}: {
  block: ContentBlock;
  field: BlockPropField;
  itemField: BlockPropField;
  item: Record<string, unknown>;
  index: number;
  onUpdate: (index: number, itemField: BlockPropField, value: unknown) => void;
}) {
  const value = item[itemField.key];
  const set = (next: unknown) => onUpdate(index, itemField, next);

  if (itemField.type === "boolean") return <Toggle checked={Boolean(value)} onChange={set} label={itemField.label} />;
  if (itemField.type === "select") {
    return (
      <Select value={value === undefined || value === null ? "" : String(value)} onChange={(e) => set(e.target.value)}>
        <option value="">—</option>
        {(itemField.options ?? []).map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </Select>
    );
  }
  if (itemField.type === "color") {
    return (
      <div className="flex items-center gap-2">
        <input
          type="color"
          value={typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : "#000000"}
          onChange={(e) => set(e.target.value)}
          className="h-8 w-10 cursor-pointer rounded border border-[rgb(var(--border))] bg-transparent"
          aria-label={itemField.label}
        />
        <Input value={typeof value === "string" ? value : ""} onChange={(e) => set(e.target.value)} className="font-mono !text-xs" />
      </div>
    );
  }
  if (itemField.type === "media") {
    return <RepeaterMediaControl siteId={useEditorStore.getState().siteId} value={value} set={set} label={itemField.label} />;
  }
  if (itemField.type === "textarea" || itemField.type === "richtext") {
    return <Textarea value={value === undefined || value === null ? "" : String(value)} onChange={(e) => set(e.target.value)} rows={2} />;
  }
  if (itemField.type === "number") {
    return <Input type="number" value={value === undefined || value === null ? "" : String(value)} onChange={(e) => set(e.target.value === "" ? undefined : Number(e.target.value))} />;
  }
  void block;
  void field;
  return <Input value={value === undefined || value === null ? "" : String(value)} onChange={(e) => set(e.target.value)} placeholder={itemField.placeholder} />;
}

function RepeaterMediaControl({ siteId, value, set, label }: { siteId: string; value: unknown; set: (next: unknown) => void; label: string }) {
  const mediaMap = useEditorStore((s) => s.mediaMap);
  const [open, setOpen] = useState(false);
  const mediaId = typeof value === "string" ? value : "";
  const entry = mediaId ? mediaMap[mediaId] : null;
  return (
    <div className="flex items-center gap-2">
      {entry ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={entry.url} alt="" className="size-8 rounded border border-[rgb(var(--border))] object-cover" />
      ) : (
        <div className="grid size-8 place-items-center rounded border border-dashed border-[rgb(var(--border))] text-[9px] text-[rgb(var(--text-muted))]">—</div>
      )}
      <Button className="!px-2 !py-1 text-[11px]" onClick={() => setOpen(true)}>
        {entry ? "Replace" : "Select"}
      </Button>
      {entry && (
        <Button className="!px-2 !py-1 text-[11px] !text-red-600 dark:!text-red-400" onClick={() => set(undefined)} aria-label={`Clear ${label}`}>
          ✕
        </Button>
      )}
      <MediaPicker siteId={siteId} open={open} onClose={() => setOpen(false)} onSelect={(file) => set(file.id)} />
    </div>
  );
}

/* ------------------------------------------------------------- style panel */

const STYLE_SECTIONS: { label: string; fields: { key: keyof StyleValues; label: string; type: "text" | "select" | "color" | "number"; options?: string[] }[] }[] = [
  {
    label: "Typography",
    fields: [
      { key: "fontSize", label: "Font size", type: "text", options: undefined },
      { key: "fontWeight", label: "Weight", type: "select", options: ["", "300", "400", "500", "600", "700", "800"] },
      { key: "lineHeight", label: "Line height", type: "text" },
      { key: "letterSpacing", label: "Letter spacing", type: "text" },
      { key: "textAlign", label: "Align", type: "select", options: ["", "left", "center", "right", "justify"] },
      { key: "textTransform", label: "Transform", type: "select", options: ["", "none", "uppercase", "lowercase", "capitalize"] },
      { key: "fontFamily", label: "Font family", type: "text" },
      { key: "color", label: "Text color", type: "color" },
    ],
  },
  {
    label: "Background",
    fields: [
      { key: "backgroundColor", label: "Background", type: "color" },
      { key: "backgroundImage", label: "Image URL", type: "text" },
      { key: "backgroundSize", label: "Size", type: "select", options: ["", "cover", "contain", "auto"] },
      { key: "backgroundPosition", label: "Position", type: "text" },
    ],
  },
  {
    label: "Spacing & size",
    fields: [
      { key: "padding", label: "Padding", type: "text" },
      { key: "paddingTop", label: "Padding top", type: "text" },
      { key: "paddingBottom", label: "Padding bottom", type: "text" },
      { key: "margin", label: "Margin", type: "text" },
      { key: "width", label: "Width", type: "text" },
      { key: "maxWidth", label: "Max width", type: "text" },
      { key: "minHeight", label: "Min height", type: "text" },
    ],
  },
  {
    label: "Border & effects",
    fields: [
      { key: "borderWidth", label: "Border width", type: "text" },
      { key: "borderStyle", label: "Border style", type: "select", options: ["", "none", "solid", "dashed", "dotted"] },
      { key: "borderColor", label: "Border color", type: "color" },
      { key: "borderRadius", label: "Radius", type: "text" },
      { key: "boxShadow", label: "Shadow", type: "select", options: ["", "none", "xs", "sm", "md", "lg", "xl", "glow"] },
      { key: "opacity", label: "Opacity (0–1)", type: "number" },
    ],
  },
  {
    label: "Layout",
    fields: [
      { key: "display", label: "Display", type: "select", options: ["", "block", "flex", "grid", "inline-block", "none"] },
      { key: "flexDirection", label: "Direction", type: "select", options: ["", "row", "row-reverse", "column", "column-reverse"] },
      { key: "justifyContent", label: "Justify", type: "select", options: ["", "flex-start", "center", "flex-end", "space-between", "space-around"] },
      { key: "alignItems", label: "Align items", type: "select", options: ["", "stretch", "flex-start", "center", "flex-end", "baseline"] },
      { key: "gap", label: "Gap", type: "text" },
      { key: "position", label: "Position", type: "select", options: ["", "static", "relative", "sticky"] },
    ],
  },
];

function StyleEditor({ block, target }: { block: ContentBlock; target: "base" | "tablet" | "mobile" }) {
  const updateStyles = useEditorStore((s) => s.updateStyles);
  const values = (target === "base" ? block.styles : block.responsive?.[target]) as (StyleValues & Record<string, unknown>) | undefined;

  return (
    <div className="space-y-3">
      {STYLE_SECTIONS.map((section) => (
        <details key={section.label} className="rounded-lg border border-[rgb(var(--border))]">
          <summary className="cursor-pointer select-none px-3 py-2 text-xs font-semibold">{section.label}</summary>
          <div className="space-y-2.5 px-3 pb-3">
            {section.fields.map((field) => {
              const value = values?.[field.key];
              const set = (next: unknown) =>
                updateStyles(
                  block.id,
                  next === "" || next === undefined ? { [field.key]: undefined } : ({ [field.key]: field.type === "number" ? Number(next) : next } as Partial<StyleValues>),
                  target,
                );
              return (
                <div key={String(field.key)}>
                  <span className="mb-1 block text-[11px] text-[rgb(var(--text-muted))]">{field.label}</span>
                  {field.type === "select" ? (
                    <Select value={value === undefined || value === null ? "" : String(value)} onChange={(e) => set(e.target.value)}>
                      {(field.options ?? [""]).map((option) => (
                        <option key={option} value={option}>
                          {option === "" ? "— default —" : option}
                        </option>
                      ))}
                    </Select>
                  ) : field.type === "color" ? (
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : "#000000"}
                        onChange={(e) => set(e.target.value)}
                        className="h-7 w-9 cursor-pointer rounded border border-[rgb(var(--border))] bg-transparent"
                        aria-label={field.label}
                      />
                      <Input value={typeof value === "string" ? value : ""} onChange={(e) => set(e.target.value)} placeholder="token or #hex" className="font-mono !text-xs !py-1.5" />
                    </div>
                  ) : (
                    <Input
                      type={field.type === "number" ? "number" : "text"}
                      value={value === undefined || value === null ? "" : String(value)}
                      onChange={(e) => set(e.target.value)}
                      className="!text-xs !py-1.5"
                      placeholder={field.type === "number" ? "" : "auto"}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </details>
      ))}
    </div>
  );
}

function useSelectedBlockSafe(): ContentBlock | null {
  const selectedId = useEditorStore((s) => s.selectedId);
  const blocks = useEditorStore((s) => s.blocks);
  if (!selectedId) return null;
  const found = findBlockById(blocks, selectedId);
  return found;
}

function findBlockById(blocks: ContentBlock[], id: string): ContentBlock | null {
  for (const block of blocks) {
    if (block.id === id) return block;
    if (block.children) {
      const found = findBlockById(block.children, id);
      if (found) return found;
    }
  }
  return null;
}

/* ---------------------------------------------------------- animation panel */

const ANIMATION_PRESETS = [
  "", "fade-in", "fade-out", "slide-up", "slide-down", "slide-left", "slide-right",
  "zoom-in", "zoom-out", "rotate", "stagger", "reveal", "parallax", "scale", "scroll-progress", "counter", "text-reveal",
];
const ANIMATION_TRIGGERS = ["", "on-load", "on-scroll", "on-hover"];
const ANIMATION_EASINGS = ["", "none", "power1.out", "power2.out", "power3.out", "power4.out", "back.out(1.7)", "expo.out", "sine.inOut", "elastic.out(1,0.5)"];

function AnimationEditor({ block }: { block: ContentBlock }) {
  const updateAnimation = useEditorStore((s) => s.updateAnimation);
  const animation = (block.animation ?? {}) as AnimationConfig;

  const set = (patch: Partial<AnimationConfig>) => updateAnimation(block.id, { ...animation, ...patch });

  return (
    <div className="space-y-2.5">
      <Field label="Preset">
        <Select value={animation.preset ?? ""} onChange={(e) => (e.target.value ? set({ preset: e.target.value as AnimationConfig["preset"] }) : updateAnimation(block.id, null))}>
          {ANIMATION_PRESETS.map((preset) => (
            <option key={preset} value={preset}>
              {preset === "" ? "None" : preset}
            </option>
          ))}
        </Select>
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Trigger">
          <Select value={animation.trigger ?? ""} onChange={(e) => set({ trigger: (e.target.value || undefined) as AnimationConfig["trigger"] })}>
            {ANIMATION_TRIGGERS.map((trigger) => (
              <option key={trigger} value={trigger}>
                {trigger === "" ? "Default" : trigger}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Easing">
          <Select value={animation.easing ?? ""} onChange={(e) => set({ easing: (e.target.value || undefined) as AnimationConfig["easing"] })}>
            {ANIMATION_EASINGS.map((easing) => (
              <option key={easing} value={easing}>
                {easing === "" ? "Default" : easing}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Duration (s)">
          <Input type="number" step={0.1} min={0} max={10} value={animation.duration ?? ""} onChange={(e) => set({ duration: e.target.value === "" ? undefined : Number(e.target.value) })} />
        </Field>
        <Field label="Delay (s)">
          <Input type="number" step={0.1} min={0} max={10} value={animation.delay ?? ""} onChange={(e) => set({ delay: e.target.value === "" ? undefined : Number(e.target.value) })} />
        </Field>
        <Field label="Distance (px)">
          <Input type="number" min={0} max={400} value={animation.distance ?? ""} onChange={(e) => set({ distance: e.target.value === "" ? undefined : Number(e.target.value) })} />
        </Field>
        <Field label="Stagger (s)">
          <Input type="number" step={0.05} min={0} max={2} value={animation.stagger ?? ""} onChange={(e) => set({ stagger: e.target.value === "" ? undefined : Number(e.target.value) })} />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Direction">
          <Select value={animation.direction ?? ""} onChange={(e) => set({ direction: (e.target.value || undefined) as AnimationConfig["direction"] })}>
            <option value="">—</option>
            {["up", "down", "left", "right"].map((direction) => (
              <option key={direction} value={direction}>
                {direction}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Repeat">
          <Input type="number" min={0} max={20} value={animation.repeat ?? ""} onChange={(e) => set({ repeat: e.target.value === "" ? undefined : Number(e.target.value) })} />
        </Field>
      </div>
      <div className="flex items-center justify-between text-xs">
        <span className="flex items-center gap-2">
          <Toggle checked={Boolean(animation.yoyo)} onChange={(yoyo) => set({ yoyo })} label="Yoyo" /> Yoyo
        </span>
        <span className="flex items-center gap-2">
          <Toggle checked={animation.once !== false} onChange={(once) => set({ once })} label="Play once" /> Once
        </span>
      </div>
      <div className="flex gap-1.5">
        <Button
          className="flex-1 !px-2 !py-1.5 text-[11px]"
          disabled={!animation.preset}
          onClick={() => window.dispatchEvent(new CustomEvent("yourcms:anim-replay", { detail: { blockId: block.id } }))}
          title="Replay this block's animation in the canvas"
        >
          ▶ Replay preview
        </Button>
        {animation.preset && (
          <Button className="!px-2 !py-1.5 text-[11px]" onClick={() => updateAnimation(block.id, null)} title="Remove the animation">
            Remove
          </Button>
        )}
      </div>
      <p className="text-[10px] leading-relaxed text-[rgb(var(--text-muted))]">
        Animations run through the platform runtime on published pages, previews and this canvas,
        and respect prefers-reduced-motion.
      </p>
    </div>
  );
}

/* ------------------------------------------------------------ page settings */

function PageSettingsPanel() {
  const settings = useEditorStore((s) => s.settings);
  const updateSettings = useEditorStore((s) => s.updateSettings);
  const pageTitle = useEditorStore((s) => s.pageTitle);
  const pageSlug = useEditorStore((s) => s.pageSlug);
  const layouts = useEditorStore((s) => s.layouts);

  return (
    <div className="space-y-3.5">
      <p className="text-[11px] text-[rgb(var(--text-muted))]">No block selected — showing page settings.</p>
      <Field label="Page title">
        <Input value={pageTitle} disabled />
      </Field>
      <Field label="Slug">
        <Input value={pageSlug} disabled />
      </Field>
      <Field label="Layout">
        <Select value={settings.layout ?? "standard"} onChange={(e) => updateSettings({ layout: e.target.value }, "layout")}>
          {layouts.map((layout) => (
            <option key={layout} value={layout}>
              {layout}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Background color">
        <div className="flex items-center gap-2">
          <input
            type="color"
            value={/^#[0-9a-f]{6}$/i.test(settings.backgroundColor ?? "") ? (settings.backgroundColor as string) : "#ffffff"}
            onChange={(e) => updateSettings({ backgroundColor: e.target.value }, "page-bg")}
            className="h-8 w-10 cursor-pointer rounded border border-[rgb(var(--border))] bg-transparent"
            aria-label="Page background"
          />
          <Input
            value={settings.backgroundColor ?? ""}
            onChange={(e) => updateSettings({ backgroundColor: e.target.value || undefined }, "page-bg")}
            placeholder="transparent"
            className="font-mono !text-xs"
          />
        </div>
      </Field>
      <div className="space-y-2.5 rounded-lg border border-[rgb(var(--border))] p-3">
        <label className="flex items-center justify-between text-xs">
          <span>Show global header</span>
          <Toggle checked={settings.hideHeader !== true} onChange={(show) => updateSettings({ hideHeader: !show }, "hide-header")} label="Show header" />
        </label>
        <label className="flex items-center justify-between text-xs">
          <span>Show global footer</span>
          <Toggle checked={settings.hideFooter !== true} onChange={(show) => updateSettings({ hideFooter: !show }, "hide-footer")} label="Show footer" />
        </label>
        <label className="flex items-center justify-between text-xs">
          <span>Full width</span>
          <Toggle checked={settings.fullWidth === true} onChange={(fullWidth) => updateSettings({ fullWidth }, "full-width")} label="Full width" />
        </label>
      </div>
    </div>
  );
}

/* ------------------------------------------------------- document info */

function DocumentInfoPanel({ documentKind }: { documentKind: "header" | "footer" }) {
  const version = useEditorStore((s) => s.version);
  const pageStatus = useEditorStore((s) => s.pageStatus);
  return (
    <div className="space-y-3">
      <p className="text-[11px] leading-relaxed text-[rgb(var(--text-muted))]">
        No block selected. This is the global {documentKind} — it appears on every page of the site. Individual pages can hide it in
        their own settings.
      </p>
      <div className="space-y-1.5 rounded-lg border border-[rgb(var(--border))] p-3 text-xs">
        <div className="flex justify-between">
          <span className="text-[rgb(var(--text-muted))]">Document</span>
          <span className="font-medium capitalize">{documentKind}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-[rgb(var(--text-muted))]">Draft version</span>
          <span className="font-mono">v{version}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-[rgb(var(--text-muted))]">State</span>
          <Badge tone={pageStatus === "published" ? "green" : "amber"}>{pageStatus === "published" ? "Published" : "Draft changes"}</Badge>
        </div>
      </div>
      <p className="text-[10px] leading-relaxed text-[rgb(var(--text-muted))]">
        Edits save as drafts and stay private until you press Publish — visitors only ever see the published {documentKind}.
      </p>
    </div>
  );
}

/* ------------------------------------------------------------- components */

function ComponentRefPanel({ block }: { block: ContentBlock }) {
  const router = useRouter();
  const { push } = useToast();
  const siteId = useEditorStore((s) => s.siteId);
  const componentMap = useEditorStore((s) => s.componentMap);
  const [detaching, setDetaching] = useState(false);
  const raw = (block.props as { componentId?: unknown } | undefined)?.componentId;
  const cid = typeof raw === "string" ? raw.trim() : "";
  const entry = cid ? componentMap[cid] : undefined;

  async function detach() {
    if (!cid) return;
    setDetaching(true);
    try {
      const detail = (await api.get(`/sites/${siteId}/components/${cid}`)) as ComponentDetail;
      const content = (detail.publishedBlocks ?? detail.blocks ?? []) as ContentBlock[];
      if (content.length === 0) {
        push("error", "This component has no content to detach");
        return;
      }
      useEditorStore.getState().detachRef(block.id, content);
      push("success", "Instance detached — it is now independent content");
    } catch (err: any) {
      push("error", err?.message ?? "Detach failed");
    } finally {
      setDetaching(false);
    }
  }

  return (
    <section className="space-y-2 rounded-lg border border-[rgb(var(--border))] p-3">
      <SectionLabel>Linked component</SectionLabel>
      {entry ? (
        <>
          <div className="space-y-1.5 text-xs">
            <div className="flex justify-between gap-2">
              <span className="shrink-0 text-[rgb(var(--text-muted))]">Component</span>
              <span className="truncate font-medium">{entry.name}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="shrink-0 text-[rgb(var(--text-muted))]">Resolves to</span>
              <span className="font-mono">published v{entry.publishedVersion}</span>
            </div>
          </div>
          <p className="text-[10px] leading-relaxed text-[rgb(var(--text-muted))]">
            This instance follows the component&apos;s latest published version. Publishing the component updates every linked
            instance on published pages.
          </p>
          <div className="flex gap-1.5">
            <Button className="!px-2 !py-1 text-[10px]" loading={detaching} onClick={detach} title="Replace this reference with an independent copy">
              Detach instance
            </Button>
            <Button className="!px-2 !py-1 text-[10px]" onClick={() => router.push(`/sites/${siteId}/builder/component/${cid}`)}>
              Edit component
            </Button>
          </div>
        </>
      ) : (
        <>
          <Badge tone="red">Unpublished or missing</Badge>
          <p className="text-[10px] leading-relaxed text-[rgb(var(--text-muted))]">
            This reference points at a component that is not published on this site
            {cid ? (
              <>
                {" "}
                (id: <span className="font-mono">{cid}</span>)
              </>
            ) : null}
            . Public output falls back safely; publish the component to make instances resolve.
          </p>
        </>
      )}
    </section>
  );
}

function ComponentInfoPanel() {
  const pageTitle = useEditorStore((s) => s.pageTitle);
  const version = useEditorStore((s) => s.version);
  const pageStatus = useEditorStore((s) => s.pageStatus);
  return (
    <div className="space-y-3">
      <p className="text-[11px] leading-relaxed text-[rgb(var(--text-muted))]">
        No block selected. This is the reusable component{" "}
        <span className="font-medium text-[rgb(var(--text))]">{pageTitle}</span> — pages can insert it as a linked instance or an
        independent copy.
      </p>
      <div className="space-y-1.5 rounded-lg border border-[rgb(var(--border))] p-3 text-xs">
        <div className="flex justify-between">
          <span className="text-[rgb(var(--text-muted))]">Draft version</span>
          <span className="font-mono">v{version}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-[rgb(var(--text-muted))]">State</span>
          <Badge tone={pageStatus === "published" ? "green" : pageStatus === "archived" ? "red" : "amber"}>
            {pageStatus === "published" ? "Published" : pageStatus === "archived" ? "Archived" : "Draft"}
          </Badge>
        </div>
      </div>
      <p className="text-[10px] leading-relaxed text-[rgb(var(--text-muted))]">
        Linked instances only resolve PUBLISHED content. Save your edits, then press Publish to update every linked instance.
      </p>
    </div>
  );
}

function SaveAsComponentModal({ open, onClose, block }: { open: boolean; onClose: () => void; block: ContentBlock | null }) {
  const { push } = useToast();
  const siteId = useEditorStore((s) => s.siteId);
  const palette = useEditorStore((s) => s.palette);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("general");
  const [tags, setTags] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open && block) {
      const definition = palette.find((entry) => entry.type === block.type);
      setName(definition?.label ?? "Component");
      setDescription("");
      setCategory(definition?.category ?? "general");
      setTags("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  async function save() {
    if (!block || name.trim().length < 2) {
      push("error", "Component name must be at least 2 characters");
      return;
    }
    setSaving(true);
    try {
      await api.post(`/sites/${siteId}/components`, {
        name: name.trim(),
        description: description.trim() || null,
        category: category.trim() || "general",
        tags: tags
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean)
          .slice(0, 12),
        blocks: [block],
      });
      push("success", `"${name.trim()}" saved — insert it from the Components tab`);
      window.dispatchEvent(new CustomEvent("yourcms:components-changed"));
      onClose();
    } catch (err: any) {
      push("error", err?.message ?? "Could not save component");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Save selection as component"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={saving} onClick={save} disabled={name.trim().length < 2}>
            Save component
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-xs leading-relaxed text-[rgb(var(--text-muted))]">
          The selected block and its children become a reusable component. Insert it later as a linked instance (follows
          publishes) or an independent copy.
        </p>
        <Field label="Name">
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={160} autoFocus />
        </Field>
        <Field label="Description (optional)">
          <Input value={description} onChange={(e) => setDescription(e.target.value)} maxLength={191} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Category">
            <Input value={category} onChange={(e) => setCategory(e.target.value)} maxLength={80} placeholder="general" />
          </Field>
          <Field label="Tags (comma separated)">
            <Input value={tags} onChange={(e) => setTags(e.target.value)} maxLength={200} placeholder="hero, marketing" />
          </Field>
        </div>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ shell */

export function Inspector({ scope }: { scope?: BuilderScope }) {
  const selected = useSelectedBlockSafe();
  const palette = useEditorStore((s) => s.palette);
  const breakpoint = useEditorStore((s) => s.breakpoint);
  const removeBlockById = useEditorStore((s) => s.removeBlockById);
  const duplicateSelected = useEditorStore((s) => s.duplicateSelected);
  const [styleTarget, setStyleTarget] = useState<"base" | "tablet" | "mobile">("base");
  const [saveAsOpen, setSaveAsOpen] = useState(false);

  const definition: PaletteBlock | undefined = selected ? palette.find((block) => block.type === selected.type) : undefined;
  const fields = useMemo(() => (definition?.props ?? []).filter((field) => field.group !== "style"), [definition]);
  const contentFields = fields.filter((field) => field.group === "content" || field.group === "data");
  const behaviorFields = fields.filter((field) => field.group === "behavior");
  const isRef = selected?.type === "component-ref";

  return (
    <div className="surface flex h-full w-80 shrink-0 flex-col border-l">
      <div className="flex items-center justify-between border-b border-[rgb(var(--border))] px-3 py-2.5">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-[rgb(var(--text-muted))]">
          {selected
            ? definition?.label ?? selected.type
            : scope?.kind === "document"
              ? "Document"
              : scope?.kind === "component"
                ? "Component"
                : "Page settings"}
        </h2>
        {selected && (
          <div className="flex gap-1">
            {!isRef && (
              <Button className="!px-2 !py-1 text-[10px]" onClick={() => setSaveAsOpen(true)} title="Save this block as a reusable component">
                Save as comp.
              </Button>
            )}
            <Button className="!px-2 !py-1 text-[10px]" onClick={duplicateSelected} title="Duplicate (⌘D)">
              Duplicate
            </Button>
            <Button className="!px-2 !py-1 text-[10px] !text-red-600 dark:!text-red-400" onClick={() => removeBlockById(selected.id)} title="Delete (⌫)">
              Delete
            </Button>
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto scrollbar-thin p-3">
        {!selected &&
          (scope?.kind === "document" ? (
            <DocumentInfoPanel documentKind={scope.documentKind} />
          ) : scope?.kind === "component" ? (
            <ComponentInfoPanel />
          ) : (
            <PageSettingsPanel />
          ))}

        {selected && (
          <div className="space-y-4">
            {isRef && <ComponentRefPanel block={selected} />}

            {contentFields.length > 0 && (
              <section className="space-y-3">
                <SectionLabel>Content</SectionLabel>
                {contentFields.map((field) => (
                  <FieldControl key={field.key} block={selected} field={field} />
                ))}
              </section>
            )}

            {behaviorFields.length > 0 && (
              <section className="space-y-3">
                <SectionLabel>Behavior</SectionLabel>
                {behaviorFields.map((field) => (
                  <FieldControl key={field.key} block={selected} field={field} />
                ))}
              </section>
            )}

            <section className="space-y-2">
              <SectionLabel>Style</SectionLabel>
              <div className="flex gap-1" role="tablist" aria-label="Style breakpoint">
                {(["base", "tablet", "mobile"] as const).map((target) => (
                  <button
                    key={target}
                    role="tab"
                    aria-selected={styleTarget === target}
                    onClick={() => setStyleTarget(target)}
                    className={`flex-1 rounded-md px-2 py-1 text-[10px] font-semibold capitalize ${
                      styleTarget === target ? "bg-brand-600 text-white" : "bg-[rgb(var(--surface-3))] text-[rgb(var(--text-muted))]"
                    }`}
                  >
                    {target === "base" ? "Desktop" : target}
                  </button>
                ))}
              </div>
              <StyleEditor block={selected} target={styleTarget} />
              <div className="flex items-center justify-between rounded-lg border border-[rgb(var(--border))] px-3 py-2 text-xs">
                <span className="text-[rgb(var(--text-muted))]">Hide on {breakpoint === "mobile" ? "mobile" : "tablet"}</span>
                <HideToggle block={selected} />
              </div>
            </section>

            <section className="space-y-2">
              <SectionLabel>Animation</SectionLabel>
              <AnimationEditor block={selected} />
            </section>

            <section className="space-y-2">
              <SectionLabel>Advanced</SectionLabel>
              <p className="break-all font-mono text-[10px] text-[rgb(var(--text-muted))]">id: {selected.id}</p>
              <label className="flex items-center justify-between text-xs">
                <span className="text-[rgb(var(--text-muted))]">Lock block</span>
                <Toggle checked={selected.locked === true} onChange={(locked) => useEditorStore.getState().setLocked(selected.id, locked)} label="Lock block" />
              </label>
            </section>
          </div>
        )}
      </div>

      <SaveAsComponentModal open={saveAsOpen} onClose={() => setSaveAsOpen(false)} block={selected} />
    </div>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <p className="text-[10px] font-semibold uppercase tracking-wider text-[rgb(var(--text-muted))]">{children}</p>;
}

function FieldControl({ block, field }: { block: ContentBlock; field: BlockPropField }) {
  const control = usePropControl(block, field);
  return (
    <div>
      <span className="mb-1 block text-[11px] font-medium text-[rgb(var(--text-muted))]">
        {field.label}
        {field.description ? <span className="ml-1 font-normal opacity-70">· {field.description}</span> : null}
      </span>
      {control}
    </div>
  );
}

function HideToggle({ block }: { block: ContentBlock }) {
  const breakpoint = useEditorStore((s) => s.breakpoint);
  const setHideOn = useEditorStore((s) => s.setHideOn);
  const target: "tablet" | "mobile" = breakpoint === "mobile" ? "mobile" : "tablet";
  const hidden = (block.responsive?.hideOn ?? []).includes(target);
  return <Toggle checked={hidden} onChange={(next) => setHideOn(block.id, target, next)} label={`Hide on ${target}`} />;
}