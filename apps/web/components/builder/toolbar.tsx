"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useEditorStore, type Breakpoint } from "@/lib/editor/store";
import { triggerSave } from "@/lib/editor/save-bridge";
import type { BuilderScope, PageSummary } from "@/lib/types";
import { Badge, Button, Spinner } from "@/components/ui";

const DEVICE_LABELS: Record<Breakpoint, string> = { desktop: "Desktop", tablet: "Tablet", mobile: "Mobile" };

function DeviceIcon({ breakpoint }: { breakpoint: Breakpoint }) {
  if (breakpoint === "desktop") {
    return (
      <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
        <rect x="2" y="4" width="20" height="13" rx="2" />
        <path d="M8 21h8m-4-4v4" />
      </svg>
    );
  }
  if (breakpoint === "tablet") {
    return (
      <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
        <rect x="4" y="2" width="16" height="20" rx="2" />
        <path d="M10 18.5h4" />
      </svg>
    );
  }
  return (
    <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
      <rect x="7" y="2" width="10" height="20" rx="2" />
      <path d="M11 18.5h2" />
    </svg>
  );
}

interface ToolbarProps {
  siteName: string;
  scope: BuilderScope;
  pages: PageSummary[];
  onOpenRevisions: () => void;
  /** Saves (if dirty) and publishes the current scope's document. */
  onPublish: () => Promise<void>;
  /** Opens a draft preview (pages) or the published site (documents). */
  onPreview: () => Promise<void>;
}

export function BuilderToolbar({ siteName, scope, pages, onOpenRevisions, onPublish, onPreview }: ToolbarProps) {
  const router = useRouter();

  const siteId = useEditorStore((s) => s.siteId);
  const pageId = useEditorStore((s) => s.pageId);
  const pageTitle = useEditorStore((s) => s.pageTitle);
  const pageStatus = useEditorStore((s) => s.pageStatus);
  const dirty = useEditorStore((s) => s.dirty);
  const saveState = useEditorStore((s) => s.saveState);
  const lastSavedAt = useEditorStore((s) => s.lastSavedAt);
  const breakpoint = useEditorStore((s) => s.breakpoint);
  const zoom = useEditorStore((s) => s.zoom);
  const past = useEditorStore((s) => s.past);
  const future = useEditorStore((s) => s.future);
  const setBreakpoint = useEditorStore((s) => s.setBreakpoint);
  const setZoom = useEditorStore((s) => s.setZoom);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);

  const [publishing, setPublishing] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [pageMenuOpen, setPageMenuOpen] = useState(false);
  const [, setTick] = useState(0);

  const isDocument = scope.kind === "document";
  const isComponent = scope.kind === "component";
  const documentLabel = isDocument
    ? scope.documentKind === "header"
      ? "Header"
      : "Footer"
    : isComponent
      ? pageTitle || "Component"
      : pageTitle;

  // "Saved x ago" ticker.
  useEffect(() => {
    const timer = setInterval(() => setTick((value) => value + 1), 30_000);
    return () => clearInterval(timer);
  }, []);

  function saveStatus(): { label: string; tone: "neutral" | "green" | "amber" | "red" | "blue" } {
    switch (saveState) {
      case "saving":
        return { label: "Saving…", tone: "blue" };
      case "conflict":
        return { label: "Version conflict", tone: "red" };
      case "error":
        return { label: "Save failed", tone: "red" };
      case "unsaved":
        return { label: "Unsaved changes", tone: "amber" };
      default:
        return lastSavedAt
          ? { label: `Saved ${new Date(lastSavedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`, tone: "green" }
          : { label: "Saved", tone: "green" };
    }
  }

  async function handlePublish() {
    setPublishing(true);
    try {
      await onPublish();
    } finally {
      setPublishing(false);
    }
  }

  async function handlePreview() {
    setPreviewing(true);
    try {
      await onPreview();
    } finally {
      setPreviewing(false);
    }
  }

  function exit() {
    if (useEditorStore.getState().dirty && !window.confirm("You have unsaved changes. Leave the editor anyway?")) return;
    router.push(isComponent ? `/sites/${siteId}/components` : `/sites/${siteId}/pages`);
  }

  const status = saveStatus();
  const publishedBadge = isComponent
    ? pageStatus === "archived"
      ? { tone: "neutral" as const, text: "Archived" }
      : pageStatus === "published"
        ? { tone: "green" as const, text: "Published" }
        : { tone: "amber" as const, text: "Draft" }
    : isDocument
      ? pageStatus === "published"
        ? { tone: "green" as const, text: "Published" }
        : { tone: "amber" as const, text: "Draft" }
      : pageStatus === "published"
        ? { tone: "green" as const, text: "Live" }
        : { tone: "neutral" as const, text: "Draft" };

  return (
    <div className="surface relative z-40 flex h-13 shrink-0 items-center gap-2 border-b px-3" style={{ height: 52 }}>
      {/* left: exit + title */}
      <button
        onClick={exit}
        className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm text-[rgb(var(--text-muted))] hover:bg-[rgb(var(--surface-3))] hover:text-[rgb(var(--text))]"
        title="Back to pages"
      >
        <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <path d="M19 12H5m7-7-7 7 7 7" />
        </svg>
        Exit
      </button>

      <div className="mx-1 h-6 w-px bg-[rgb(var(--border))]" />

      {isDocument || isComponent ? (
        <div className="flex items-center gap-2 px-2.5 py-1.5">
          <span className="text-sm font-medium">{documentLabel}</span>
          <Badge tone={publishedBadge.tone}>{publishedBadge.text}</Badge>
        </div>
      ) : (
        <div className="relative">
          <button
            onClick={() => setPageMenuOpen((value) => !value)}
            className="flex max-w-64 items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm hover:bg-[rgb(var(--surface-3))]"
            aria-haspopup="listbox"
            aria-expanded={pageMenuOpen}
          >
            <span className="truncate font-medium">{documentLabel}</span>
            <Badge tone={publishedBadge.tone}>{publishedBadge.text}</Badge>
            <svg className="size-3.5 shrink-0 text-[rgb(var(--text-muted))]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>
          {pageMenuOpen && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setPageMenuOpen(false)} />
              <div className="surface absolute left-0 z-20 mt-1 max-h-80 w-64 overflow-y-auto scrollbar-thin rounded-xl border p-1.5 shadow-xl" role="listbox">
                <p className="px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-[rgb(var(--text-muted))]">{siteName} · pages</p>
                {pages.map((page) => (
                  <button
                    key={page.id}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-[rgb(var(--surface-3))] ${page.id === pageId ? "bg-[rgb(var(--surface-3))] font-medium" : ""}`}
                    onClick={() => {
                      setPageMenuOpen(false);
                      if (page.id === pageId) return;
                      if (useEditorStore.getState().dirty && !window.confirm("You have unsaved changes. Switch page anyway?")) return;
                      router.push(`/sites/${siteId}/builder/${page.id}`);
                    }}
                  >
                    <span className="truncate">{page.title}</span>
                    <span className="shrink-0 font-mono text-[10px] text-[rgb(var(--text-muted))]">{page.slug}</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* center: undo/redo + devices + zoom */}
      <div className="mx-auto flex items-center gap-1.5">
        <div className="flex overflow-hidden rounded-lg border border-[rgb(var(--border))]">
          <button
            onClick={undo}
            disabled={past.length === 0}
            className="px-2.5 py-1.5 text-[rgb(var(--text-muted))] hover:bg-[rgb(var(--surface-3))] disabled:opacity-35"
            title="Undo (⌘Z)"
            aria-label="Undo"
          >
            <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <path d="M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
            </svg>
          </button>
          <button
            onClick={redo}
            disabled={future.length === 0}
            className="border-l border-[rgb(var(--border))] px-2.5 py-1.5 text-[rgb(var(--text-muted))] hover:bg-[rgb(var(--surface-3))] disabled:opacity-35"
            title="Redo (⌘⇧Z)"
            aria-label="Redo"
          >
            <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <path d="m15 14 5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
            </svg>
          </button>
        </div>

        <div className="flex overflow-hidden rounded-lg border border-[rgb(var(--border))]" role="group" aria-label="Device preview">
          {(Object.keys(DEVICE_LABELS) as Breakpoint[]).map((device) => (
            <button
              key={device}
              onClick={() => setBreakpoint(device)}
              className={`px-2.5 py-1.5 ${breakpoint === device ? "bg-brand-600/15 text-brand-700 dark:text-brand-300" : "text-[rgb(var(--text-muted))] hover:bg-[rgb(var(--surface-3))]"}`}
              title={DEVICE_LABELS[device]}
              aria-pressed={breakpoint === device}
              aria-label={DEVICE_LABELS[device]}
            >
              <DeviceIcon breakpoint={device} />
            </button>
          ))}
        </div>

        <div className="flex items-center overflow-hidden rounded-lg border border-[rgb(var(--border))]">
          <button onClick={() => setZoom(zoom - 0.1)} className="px-2 py-1.5 text-sm text-[rgb(var(--text-muted))] hover:bg-[rgb(var(--surface-3))]" aria-label="Zoom out">
            −
          </button>
          <span className="w-11 border-x border-[rgb(var(--border))] py-1 text-center text-[11px] tabular-nums text-[rgb(var(--text-muted))]">{Math.round(zoom * 100)}%</span>
          <button onClick={() => setZoom(zoom + 0.1)} className="px-2 py-1.5 text-sm text-[rgb(var(--text-muted))] hover:bg-[rgb(var(--surface-3))]" aria-label="Zoom in">
            +
          </button>
        </div>
      </div>

      {/* right: status + actions */}
      <div className="flex items-center gap-2">
        <span className="hidden items-center gap-1.5 text-xs text-[rgb(var(--text-muted))] sm:flex" aria-live="polite">
          {saveState === "saving" && <Spinner className="size-3.5" />}
          <Badge tone={status.tone}>{status.label}</Badge>
        </span>

        <Button
          className="!px-2.5 !py-1.5 text-xs"
          onClick={() => triggerSave()}
          disabled={!dirty && saveState !== "error"}
          title="Save draft (⌘S)"
        >
          Save
        </Button>
        <Button className="!px-2.5 !py-1.5 text-xs" onClick={onOpenRevisions} title="Revision history">
          History
        </Button>
        {!isComponent && (
          <Button className="!px-2.5 !py-1.5 text-xs" loading={previewing} onClick={handlePreview} title={isDocument ? "Open the published site" : "Open preview in a new tab"}>
            {isDocument ? "View site" : "Preview"}
          </Button>
        )}
        <Button variant="primary" className="!px-3 !py-1.5 text-xs" loading={publishing} onClick={handlePublish} title={isComponent ? "Publish the component" : isDocument ? `Publish the ${documentLabel.toLowerCase()}` : "Publish this page"}>
          Publish
        </Button>
      </div>
    </div>
  );
}