"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { BASE_CSS, renderBlocks } from "@yourcms/renderer";
import { tokensToCss } from "@yourcms/design-tokens";
import { collectAnimationConfigs } from "@yourcms/animation-engine";
import type { ContentBlock } from "@yourcms/shared-types";
import { API_URL } from "@/lib/api";
import { useEditorStore, type DropTarget } from "@/lib/editor/store";
import { findNode } from "@/lib/editor/tree";
import { hydrateComponents } from "@/lib/editor/hydrate";
import type { PaletteBlock } from "@/lib/types";

const DEVICE_WIDTHS: Record<string, number | null> = { desktop: null, tablet: 768, mobile: 390 };

/** Which DOM element inside a block is editable inline, and which prop it maps to. */
const INLINE_TEXT: Record<string, { selector: string; path: string }[]> = {
  heading: [{ selector: "h1,h2,h3,h4,h5,h6", path: "text" }],
  paragraph: [{ selector: "p", path: "text" }],
  badge: [{ selector: ".yc-badge", path: "text" }],
  quote: [{ selector: "blockquote p, .yc-quote-text, p", path: "text" }],
  "cta-button": [{ selector: "a,button", path: "label" }],
  hero: [
    { selector: "h1,h2", path: "heading.text" },
    { selector: ".yc-hero-sub", path: "subheading.0.text" },
    { selector: ".yc-hero-eyebrow", path: "eyebrow" },
  ],
  "contact-card": [{ selector: ".yc-contact-card h2, .yc-contact-card h3, h2,h3", path: "heading" }],
};

const EDITOR_CSS = `
.yc-editor-overlay{position:absolute;top:0;left:0;width:100%;pointer-events:none;z-index:2147483000;font-family:ui-sans-serif,system-ui,sans-serif;}
.yc-editor-outline{position:absolute;border:1px solid oklch(0.62 0.19 255 / 0.75);border-radius:2px;}
.yc-editor-outline-selected{position:absolute;border:2px solid oklch(0.58 0.19 255);border-radius:2px;}
.yc-editor-label{position:absolute;transform:translateY(-100%);background:oklch(0.58 0.19 255);color:#fff;font-size:10px;font-weight:600;line-height:1;padding:3px 6px;border-radius:4px 4px 0 0;white-space:nowrap;pointer-events:none;}
.yc-editor-handle{position:absolute;pointer-events:auto;cursor:grab;display:flex;align-items:center;gap:3px;background:oklch(0.58 0.19 255);color:#fff;font-size:10px;font-weight:600;line-height:1;padding:3px 6px;border-radius:4px;transform:translateY(-100%);user-select:none;}
.yc-editor-handle:active{cursor:grabbing;}
.yc-editor-drop-line{position:absolute;height:3px;background:oklch(0.62 0.19 255);border-radius:2px;pointer-events:none;box-shadow:0 0 0 1px rgb(255 255 255 / 0.6);}
.yc-editor-drop-box{position:absolute;border:2px dashed oklch(0.62 0.19 255);border-radius:4px;background:oklch(0.62 0.19 255 / 0.07);pointer-events:none;}
.yc-editor-empty{position:absolute;border:1.5px dashed rgb(148 163 184 / 0.9);border-radius:6px;background:rgb(148 163 184 / 0.08);display:flex;align-items:center;justify-content:center;color:rgb(100 116 139);font-size:11px;font-weight:500;pointer-events:auto;cursor:pointer;}
.yc-editor-inline[contenteditable="true"]{outline:2px solid oklch(0.62 0.19 255);outline-offset:2px;border-radius:2px;cursor:text;}
`;

interface CanvasProps {
  tokens: Record<string, unknown> | null;
  /**
   * Forms context for the canvas: published form entries (public keys stripped
   * upstream so canvas forms are PREVIEW mode — the runtime never submits real
   * data from the editor) plus id→name labels for unpublished-form placeholders.
   */
  formsContext?: {
    forms?: Record<string, import("@/lib/types").PublishedFormEntry>;
    formNames?: Record<string, string>;
  } | null;
  /**
   * Collections context for the canvas: the render map (published entries
   * only) plus id→name labels — the builder-mode signal that turns
   * unresolved collection references into actionable placeholders.
   */
  collectionsContext?: {
    collections?: Record<string, import("@/lib/types").RenderCollection>;
    collectionNames?: Record<string, string>;
  } | null;
}

export function BuilderCanvas({ tokens, formsContext, collectionsContext }: CanvasProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [, forceMeasure] = useState(0);

  const blocks = useEditorStore((s) => s.blocks);
  const mediaMap = useEditorStore((s) => s.mediaMap);
  const componentMap = useEditorStore((s) => s.componentMap);
  const palette = useEditorStore((s) => s.palette);
  const selectedId = useEditorStore((s) => s.selectedId);
  const hoveredId = useEditorStore((s) => s.hoveredId);
  const breakpoint = useEditorStore((s) => s.breakpoint);
  const zoom = useEditorStore((s) => s.zoom);
  const drag = useEditorStore((s) => s.drag);
  const dropTarget = useEditorStore((s) => s.dropTarget);
  const inlineEditId = useEditorStore((s) => s.inlineEditId);
  const settings = useEditorStore((s) => s.settings);

  const labels = useMemo(() => {
    const map: Record<string, string> = {};
    for (const block of palette) map[block.type] = block.label;
    return map;
  }, [palette]);

  const paletteByType = useMemo(() => {
    const map = new Map<string, PaletteBlock>();
    for (const block of palette) map.set(block.type, block);
    return map;
  }, [palette]);

  /** Display label: component refs show their component's name. */
  const labelFor = (block: ContentBlock): string => {
    if (block.type === "component-ref") {
      const raw = (block.props as { componentId?: unknown } | undefined)?.componentId;
      const cid = typeof raw === "string" ? raw.trim() : "";
      const name = cid ? componentMap[cid]?.name : undefined;
      return name ? `Component: ${name}` : "Component (unpublished)";
    }
    return labels[block.type] ?? block.type;
  };

  // Linked component instances render from PUBLISHED component content (the
  // same data the public site resolves), with per-instance ids. Unresolved
  // refs stay in place so the renderer's warning box is visible to editors.
  const hydrated = useMemo(
    () => hydrateComponents(blocks as ContentBlock[], componentMap),
    [blocks, componentMap],
  );
  const hydratedRef = useRef(hydrated);
  useEffect(() => {
    hydratedRef.current = hydrated;
  }, [hydrated]);

  const html = useMemo(() => {
    const resolveMedia = (id: string) => mediaMap[id] ?? null;
    try {
      return renderBlocks(hydrated.blocks, {
        resolveMedia,
        baseUrl: window.location.origin,
        forms: formsContext?.forms,
        formNames: formsContext?.formNames,
        collections: collectionsContext?.collections,
        collectionNames: collectionsContext?.collectionNames,
      });
    } catch {
      return "<p>Render error</p>";
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, mediaMap, formsContext, collectionsContext]);

  const tokensCss = useMemo(() => {
    if (!tokens) return "";
    try {
      return tokensToCss(tokens as never);
    } catch {
      return "";
    }
  }, [tokens]);

  const pageBackground = typeof settings.backgroundColor === "string" ? settings.backgroundColor : "";

  /* ------------------------------------------------------------- iframe boot */

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    const doc = iframe.contentDocument;
    if (!doc) return;
    doc.open();
    doc.write(
      `<!doctype html><html lang="en"><head><meta charset="utf-8" />` +
        `<style>${BASE_CSS}</style><style>${tokensCss}</style><style>${EDITOR_CSS}</style>` +
        (pageBackground ? `<style>body{background:${pageBackground};}</style>` : "") +
        `</head><body><div id="yc-canvas-root"></div><div id="yc-canvas-overlay" class="yc-editor-overlay"></div>` +
        // Trusted animation runtime (platform-owned scripts only — never user
        // code): config JSON kept in sync by the paint effect below.
        `<script type="application/json" id="yc-anim-config">{}</script>` +
        `<script defer src="${API_URL}/vendor/gsap.min.js"></script>` +
        `<script defer src="${API_URL}/vendor/ScrollTrigger.min.js"></script>` +
        `<script defer src="${API_URL}/animation-runtime.js"></script>` +
        // Trusted form runtime: preview-mode forms never submit (no public keys
        // reach the canvas); it shows an inline notice instead.
        `<script defer src="${API_URL}/form-runtime.js"></script>` +
        `</body></html>`,
    );
    doc.close();
    setReady(true);
    return () => setReady(false);
    // Token/background changes rebuild the document shell; block edits do not.
  }, [tokensCss, pageBackground]);

  /* --------------------------------------------------------------- painting */

  useLayoutEffect(() => {
    if (!ready) return;
    const doc = iframeRef.current?.contentDocument;
    const root = doc?.getElementById("yc-canvas-root");
    if (root) root.innerHTML = html;
    // Keep the iframe's animation config in step with the document, then let
    // the trusted runtime re-sync against the freshly painted elements (it
    // prunes records for replaced DOM and initialises new ones cheaply).
    const configEl = doc?.getElementById("yc-anim-config");
    if (configEl) {
      const configs = collectAnimationConfigs(hydrated.blocks);
      configEl.textContent = JSON.stringify(configs)
        .replace(/</g, "\\u003c")
        .replace(/>/g, "\\u003e")
        .replace(/&/g, "\\u0026");
    }
    const win = doc?.defaultView as
      | (Window & { YCAnimations?: { sync?: () => void }; YCFormRuntime?: { bind?: (root?: Document) => void } })
      | undefined;
    win?.YCAnimations?.sync?.();
    win?.YCFormRuntime?.bind?.(doc ?? undefined);
    measure();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [html, ready, breakpoint, zoom]);

  const measure = useCallback(() => {
    forceMeasure((value) => value + 1);
  }, []);

  /* ------------------------------------------------------- overlay painting */

  useLayoutEffect(() => {
    if (!ready) return;
    const doc = iframeRef.current?.contentDocument;
    const overlay = doc?.getElementById("yc-canvas-overlay");
    if (!doc || !overlay) return;
    overlay.innerHTML = "";

    const docScrollX = doc.defaultView?.scrollX ?? 0;
    const docScrollY = doc.defaultView?.scrollY ?? 0;

    const rectOf = (id: string | null): DOMRect | null => {
      if (!id) return null;
      // A linked reference renders as its first hydrated instance block.
      const resolved = hydrated.refToFirst.get(id) ?? id;
      const el = doc!.getElementById("yc-" + resolved.replace(/[^a-zA-Z0-9_-]/g, ""));
      return el ? el.getBoundingClientRect() : null;
    };

    const place = (rect: DOMRect) => ({ left: rect.left + docScrollX, top: rect.top + docScrollY, width: rect.width, height: rect.height });

    const addBox = (className: string, rect: DOMRect) => {
      const box = doc!.createElement("div");
      box.className = className;
      const p = place(rect);
      box.style.left = `${p.left}px`;
      box.style.top = `${p.top}px`;
      box.style.width = `${p.width}px`;
      box.style.height = `${p.height}px`;
      overlay.appendChild(box);
      return box;
    };

    // Empty container hints (only containers with no children).
    const containerTypes = new Set(palette.filter((block) => block.container).map((block) => block.type));
    for (const block of blocks) {
      walkForEmpty(block, containerTypes, (empty) => {
        const rect = rectOf(empty.id);
        if (!rect || rect.width === 0) return;
        const hint = doc!.createElement("div");
        hint.className = "yc-editor-empty";
        const p = place(rect);
        hint.style.left = `${p.left + 4}px`;
        hint.style.top = `${p.top + 4}px`;
        hint.style.width = `${Math.max(40, p.width - 8)}px`;
        hint.style.height = `${Math.max(28, p.height - 8)}px`;
        hint.textContent = "Drop blocks here";
        hint.addEventListener("click", (event) => {
          event.stopPropagation();
          useEditorStore.getState().select(empty.id);
        });
        overlay.appendChild(hint);
      });
    }

    // Hover outline.
    if (hoveredId && hoveredId !== selectedId) {
      const rect = rectOf(hoveredId);
      if (rect) addBox("yc-editor-outline", rect);
    }

    // Selection outline + breadcrumb label + drag handle.
    if (selectedId) {
      const rect = rectOf(selectedId);
      if (rect) {
        const box = addBox("yc-editor-outline-selected", rect);
        void box;
        const location = findNode(blocks, selectedId);
        const chain = location ? [...location.ancestors, location.block] : [];
        const label = doc!.createElement("div");
        label.className = "yc-editor-label";
        const p = place(rect);
        label.style.left = `${p.left}px`;
        label.style.top = `${p.top}px`;
        label.textContent = chain.map(labelFor).join(" › ");
        overlay.appendChild(label);

        const handle = doc!.createElement("div");
        handle.className = "yc-editor-handle";
        handle.style.left = `${p.left}px`;
        handle.style.top = `${p.top - 18}px`;
        handle.textContent = "⠿ " + (location ? labelFor(location.block) : "");
        handle.draggable = true;
        handle.addEventListener("dragstart", (event) => {
          event.dataTransfer?.setData("application/x-yc-move", selectedId);
          if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
          useEditorStore.getState().setDrag({ kind: "move", blockId: selectedId });
        });
        handle.addEventListener("dragend", () => {
          useEditorStore.getState().setDrag(null);
          useEditorStore.getState().setDropTarget(null);
        });
        overlay.appendChild(handle);
      }
    }

    // Drop indicator.
    if (dropTarget) {
      const indicator = doc!.createElement("div");
      if (dropTarget.mode === "inside" && dropTarget.anchorId) {
        const rect = rectOf(dropTarget.anchorId);
        if (rect) {
          indicator.className = "yc-editor-drop-box";
          const p = place(rect);
          indicator.style.left = `${p.left}px`;
          indicator.style.top = `${p.top}px`;
          indicator.style.width = `${p.width}px`;
          indicator.style.height = `${p.height}px`;
          overlay.appendChild(indicator);
        }
      } else {
        const anchorRect = dropTarget.anchorId ? rectOf(dropTarget.anchorId) : null;
        const line = doc!.createElement("div");
        line.className = "yc-editor-drop-line";
        if (anchorRect) {
          const p = place(anchorRect);
          line.style.left = `${p.left}px`;
          line.style.width = `${p.width}px`;
          line.style.top = `${dropTarget.mode === "before" ? p.top - 2 : p.top + p.height - 1}px`;
        } else {
          // Drop at the very end of the document.
          const body = doc!.body;
          line.style.left = "0px";
          line.style.width = `${body.clientWidth}px`;
          line.style.top = `${body.scrollHeight + docScrollY - 2}px`;
        }
        overlay.appendChild(line);
      }
    }
  });

  /* ------------------------------------------------------------- interaction */

  useEffect(() => {
    if (!ready) return;
    const iframe = iframeRef.current;
    const doc = iframe?.contentDocument;
    const win = iframe?.contentWindow;
    if (!doc || !win) return;

    const blockIdFromEvent = (event: Event): string | null => {
      const target = event.target as HTMLElement | null;
      const el = target?.closest?.('[id^="yc-"]');
      if (!el?.id) return null;
      const domId = el.id.slice(3);
      // Hydrated component instances render under generated ids — map back to
      // the owning reference block in the document.
      return hydratedRef.current.idToRef.get(domId) ?? domId;
    };

    const onClick = (event: MouseEvent) => {
      if (useEditorStore.getState().inlineEditId) return;
      const id = blockIdFromEvent(event);
      if (!id) {
        useEditorStore.getState().select(null);
        return;
      }
      if (event.altKey) {
        const location = findNode(useEditorStore.getState().blocks, id);
        const parent = location && location.ancestors.length > 0 ? location.ancestors[location.ancestors.length - 1] : null;
        useEditorStore.getState().select(parent ? parent.id : id);
        return;
      }
      useEditorStore.getState().select(id);
    };

    const onOver = (event: MouseEvent) => {
      const id = blockIdFromEvent(event);
      useEditorStore.getState().hover(id);
    };
    const onOut = (event: MouseEvent) => {
      const related = event.relatedTarget as HTMLElement | null;
      if (!related?.closest?.('[id^="yc-"]')) useEditorStore.getState().hover(null);
    };

    /* ---- drag & drop ---- */

    const computeDropTarget = (clientX: number, clientY: number): DropTarget | null => {
      const state = useEditorStore.getState();
      const el = doc.elementFromPoint(clientX, clientY) as HTMLElement | null;
      const ycEl = el?.closest?.('[id^="yc-"]') as HTMLElement | null;
      if (!ycEl?.id) {
        return state.blocks.length > 0
          ? { containerId: null, index: state.blocks.length, mode: "after", anchorId: state.blocks[state.blocks.length - 1].id }
          : { containerId: null, index: 0, mode: "inside", anchorId: null };
      }
      const rawTargetId = ycEl.id.slice(3);
      // Drops on hydrated component instances target the owning reference.
      const targetId = hydratedRef.current.idToRef.get(rawTargetId) ?? rawTargetId;
      const location = findNode(state.blocks, targetId);
      if (!location) return null;

      // Invalid move: dropping onto the dragged block or its own subtree.
      if (state.drag?.kind === "move" && state.drag.blockId) {
        const dragged = state.drag.blockId;
        if (dragged === targetId) return null;
        const draggedLocation = findNode(state.blocks, dragged);
        if (draggedLocation && (draggedLocation.block.children ?? []).some((child) => isAncestorOf(child, targetId))) return null;
      }

      const rect = ycEl.getBoundingClientRect();
      const isContainer = Boolean(paletteByType.get(location.block.type)?.container);
      const parentId = location.ancestors.length > 0 ? location.ancestors[location.ancestors.length - 1].id : null;
      const y = clientY - rect.top;

      if (isContainer && y > rect.height * 0.25 && y < rect.height * 0.75) {
        // Inside the container: before the child under the cursor, else append.
        const children = [...ycEl.querySelectorAll('[id^="yc-"]')].filter((child) => {
          const childLocation = findNode(location.block.children ?? [], (child as HTMLElement).id.slice(3));
          return childLocation?.ancestors.length === 0;
        });
        let index = (location.block.children ?? []).length;
        for (const child of children) {
          const childRect = (child as HTMLElement).getBoundingClientRect();
          if (clientY >= childRect.top && clientY <= childRect.bottom) {
            const childLocation = findNode(location.block.children ?? [], (child as HTMLElement).id.slice(3));
            if (childLocation) {
              index = childLocation.index;
              break;
            }
          }
        }
        return { containerId: targetId, index, mode: "inside", anchorId: targetId };
      }

      const before = y < rect.height / 2;
      return {
        containerId: parentId,
        index: before ? location.index : location.index + 1,
        mode: before ? "before" : "after",
        anchorId: targetId,
      };
    };

    const onDragOver = (event: DragEvent) => {
      if (!useEditorStore.getState().drag) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
      const target = computeDropTarget(event.clientX, event.clientY);
      const current = useEditorStore.getState().dropTarget;
      if (
        (target === null) !== (current === null) ||
        (target && current && (target.containerId !== current.containerId || target.index !== current.index || target.mode !== current.mode))
      ) {
        useEditorStore.getState().setDropTarget(target);
      }
    };

    const onDrop = (event: DragEvent) => {
      const state = useEditorStore.getState();
      event.preventDefault();
      const target = state.dropTarget ?? computeDropTarget(event.clientX, event.clientY);
      const movedId = event.dataTransfer?.getData("application/x-yc-move");
      const newType = event.dataTransfer?.getData("application/x-yc-new");
      if (target) {
        if (movedId || (state.drag?.kind === "move" && state.drag.blockId)) {
          state.moveBlockTo(movedId || state.drag!.blockId!, { containerId: target.containerId, index: target.index });
        } else if (newType || state.drag?.kind === "new") {
          state.addBlock(newType || state.drag!.blockType!, { containerId: target.containerId, index: target.index });
        }
      }
      state.setDrag(null);
      state.setDropTarget(null);
    };

    const onDragLeave = (event: DragEvent) => {
      if (!doc.body.contains(event.relatedTarget as Node)) useEditorStore.getState().setDropTarget(null);
    };

    /* ---- inline text editing ---- */

    const originalText = new WeakMap<HTMLElement, string>();

    const stopInlineEdit = (commit: boolean) => {
      const state = useEditorStore.getState();
      const editing = doc.querySelector('.yc-editor-inline[contenteditable="true"]') as HTMLElement | null;
      if (editing && commit) {
        const blockId = state.inlineEditId;
        const path = editing.dataset.ycPropPath;
        if (blockId && path) {
          const text = editing.textContent ?? "";
          if (originalText.has(editing) && originalText.get(editing) !== text) {
            state.updateProp(blockId, path, text);
          }
        }
      }
      if (editing) {
        editing.removeAttribute("contenteditable");
        editing.classList.remove("yc-editor-inline");
      }
      state.setInlineEdit(null);
    };

    const onDblClick = (event: MouseEvent) => {
      const state = useEditorStore.getState();
      if (state.inlineEditId) {
        stopInlineEdit(true);
        return;
      }
      const id = blockIdFromEvent(event);
      if (!id) return;
      const location = findNode(state.blocks, id);
      if (!location) return;
      const candidates = INLINE_TEXT[location.block.type] ?? [];
      const ycEl = doc.getElementById("yc-" + id.replace(/[^a-zA-Z0-9_-]/g, ""));
      if (!ycEl || candidates.length === 0) {
        state.select(id);
        return;
      }
      for (const candidate of candidates) {
        const el = ycEl.querySelector(candidate.selector) as HTMLElement | null;
        if (!el) continue;
        // Verify the mapped prop actually exists on this block before editing.
        const value = candidate.path.split(".").reduce<unknown>((cursor, segment) => {
          if (cursor && typeof cursor === "object") return (cursor as Record<string, unknown>)[/^\d+$/.test(segment) ? Number(segment) : segment];
          return undefined;
        }, location.block.props ?? {});
        if (typeof value !== "string") continue;
        originalText.set(el, value);
        el.classList.add("yc-editor-inline");
        el.dataset.ycPropPath = candidate.path;
        el.setAttribute("contenteditable", "true");
        el.focus();
        const range = doc.createRange();
        range.selectNodeContents(el);
        const selection = win.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
        state.select(id);
        state.setInlineEdit(id);
        return;
      }
      state.select(id);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (!useEditorStore.getState().inlineEditId) return;
      if (event.key === "Escape") {
        event.preventDefault();
        stopInlineEdit(false);
      }
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        stopInlineEdit(true);
      }
    };

    const onScroll = () => measure();
    const onResize = () => measure();
    const onBlurCapture = () => stopInlineEdit(true);

    doc.addEventListener("click", onClick);
    doc.addEventListener("mouseover", onOver);
    doc.addEventListener("mouseout", onOut);
    doc.addEventListener("dragover", onDragOver);
    doc.addEventListener("drop", onDrop);
    doc.addEventListener("dragleave", onDragLeave);
    doc.addEventListener("dblclick", onDblClick);
    doc.addEventListener("keydown", onKeyDown);
    doc.addEventListener("blur", onBlurCapture, true);
    win.addEventListener("scroll", onScroll);
    win.addEventListener("resize", onResize);
    return () => {
      doc.removeEventListener("click", onClick);
      doc.removeEventListener("mouseover", onOver);
      doc.removeEventListener("mouseout", onOut);
      doc.removeEventListener("dragover", onDragOver);
      doc.removeEventListener("drop", onDrop);
      doc.removeEventListener("dragleave", onDragLeave);
      doc.removeEventListener("dblclick", onDblClick);
      doc.removeEventListener("keydown", onKeyDown);
      doc.removeEventListener("blur", onBlurCapture, true);
      win.removeEventListener("scroll", onScroll);
      win.removeEventListener("resize", onResize);
    };
  }, [ready, measure, paletteByType]);

  /* Palette drops originate in the parent document: mirror drag state there. */
  useEffect(() => {
    const onDragEnd = () => {
      const state = useEditorStore.getState();
      if (state.drag) {
        state.setDrag(null);
        state.setDropTarget(null);
      }
    };
    window.addEventListener("dragend", onDragEnd);
    window.addEventListener("drop", onDragEnd);
    return () => {
      window.removeEventListener("dragend", onDragEnd);
      window.removeEventListener("drop", onDragEnd);
    };
  }, []);

  /* Inspector "Replay preview" -> the trusted runtime replays one block. */
  useEffect(() => {
    const onReplay = (event: Event) => {
      const detail = (event as CustomEvent).detail as { blockId?: string } | undefined;
      const win = iframeRef.current?.contentWindow as
        | (Window & { YCAnimations?: { replay?: (blockId?: string) => void } })
        | undefined;
      win?.YCAnimations?.replay?.(detail?.blockId);
    };
    window.addEventListener("yourcms:anim-replay", onReplay);
    return () => window.removeEventListener("yourcms:anim-replay", onReplay);
  }, []);

  const deviceWidth = DEVICE_WIDTHS[breakpoint];

  return (
    <div className="relative h-full w-full overflow-auto scrollbar-thin bg-[rgb(var(--surface-3))] p-6" data-breakpoint={breakpoint}>
      <div
        ref={frameRef}
        className="mx-auto bg-white shadow-xl ring-1 ring-black/10 transition-[width] duration-200"
        style={{
          width: deviceWidth ? `${deviceWidth}px` : "100%",
          maxWidth: "100%",
          height: `calc((100dvh - 108px) / ${zoom})`,
          transform: `scale(${zoom})`,
          transformOrigin: "top center",
        }}
      >
        <iframe
          ref={iframeRef}
          title="Page canvas"
          className="h-full w-full border-0 bg-white"
          style={{ width: "100%", height: "100%" }}
        />
      </div>
    </div>
  );
}

function isAncestorOf(block: ContentBlock, id: string): boolean {
  if (block.id === id) return true;
  return (block.children ?? []).some((child) => isAncestorOf(child, id));
}

function walkForEmpty(block: ContentBlock, containerTypes: Set<string>, visit: (empty: ContentBlock) => void) {
  if (containerTypes.has(block.type) && (block.children ?? []).length === 0) visit(block);
  for (const child of block.children ?? []) walkForEmpty(child, containerTypes, visit);
}