"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ContentBlock, PageSettings } from "@yourcms/shared-types";
import { api } from "@/lib/api";
import { useEditorStore, type MediaEntry } from "@/lib/editor/store";
import { registerSave } from "@/lib/editor/save-bridge";
import { BuilderCanvas } from "./canvas";
import { LeftPanel } from "./left-panel";
import { Inspector } from "./inspector";
import { BuilderToolbar } from "./toolbar";
import { RevisionsDrawer } from "./revisions";
import { Button, Modal, Spinner, useToast } from "@/components/ui";
import type { PageSummary, PaletteBlock } from "@/lib/types";

const AUTOSAVE_DELAY_MS = 2000;

interface BuilderProps {
  siteId: string;
  pageId: string;
}

export function BuilderApp({ siteId, pageId }: BuilderProps) {
  const { push } = useToast();
  const store = useEditorStore();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadingError] = useState<string | null>(null);
  const [pages, setPages] = useState<PageSummary[]>([]);
  const [siteName, setSiteName] = useState("");
  const [tokens, setTokens] = useState<Record<string, unknown> | null>(null);
  const [revisionsOpen, setRevisionsOpen] = useState(false);
  const [savingNow, setSavingNow] = useState(false);

  const saveInFlight = useRef<Promise<boolean> | null>(null);
  const autosaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  /* --------------------------------------------------------------- loading */

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadingError(null);
    try {
      const [page, paletteJson, site, styles, themeBinding] = await Promise.all([
        api.get(`/sites/${siteId}/pages/${pageId}`),
        api.get("/blocks/palette"),
        api.get(`/sites/${siteId}`),
        api.get(`/sites/${siteId}/theme/styles`).catch(() => null),
        api.get(`/sites/${siteId}/theme`).catch(() => null),
      ]);

      setSiteName((site.site ?? site).name ?? "");
      const palette = (paletteJson.items ?? []) as PaletteBlock[];
      store.setPalette(palette);

      const lightTokens = (styles?.tokens?.light ?? styles?.tokens) as Record<string, unknown> | undefined;
      setTokens(lightTokens && typeof lightTokens === "object" ? lightTokens : null);

      const themeSlug = themeBinding?.theme?.slug ?? themeBinding?.binding?.themeSlug;
      if (themeSlug) {
        api
          .get(`/themes/${themeSlug}`)
          .then((detail) => {
            const layouts = (detail.layouts ?? []).map((layout: { id: string }) => layout.id);
            store.setLayouts(layouts);
          })
          .catch(() => undefined);
      }

      // Media map for canvas rendering (paginated).
      api
        .get(`/sites/${siteId}/media?pageSize=100`)
        .then(async (json) => {
          const map: Record<string, MediaEntry> = {};
          const collect = (items: any[]) => {
            for (const item of items) map[item.id] = { url: item.url, alt: item.altText, width: item.width, height: item.height };
          };
          collect(json.items ?? []);
          const total = json.total ?? 0;
          let fetched = (json.items ?? []).length;
          while (fetched < total && fetched < 1000) {
            const next = await api.get(`/sites/${siteId}/media?pageSize=100&page=${Math.floor(fetched / 100) + 1}`);
            collect(next.items ?? []);
            if ((next.items ?? []).length === 0) break;
            fetched += next.items.length;
          }
          store.setMediaMap(map);
        })
        .catch(() => undefined);

      api
        .get(`/sites/${siteId}/pages?pageSize=100`)
        .then((json) => setPages(json.items ?? []))
        .catch(() => undefined);

      const content = (page.content ?? {}) as { settings?: PageSettings; blocks?: ContentBlock[] };
      store.load({
        siteId,
        pageId: page.id,
        pageTitle: page.title,
        pageSlug: page.slug,
        version: page.version,
        pageStatus: page.status,
        isHomepage: Boolean(page.isHomepage),
        blocks: (content.blocks ?? []) as ContentBlock[],
        settings: { title: page.title, layout: "standard", ...(content.settings ?? {}) },
      });
    } catch (err: any) {
      setLoadingError(err?.message ?? "Failed to load the page");
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [siteId, pageId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  /* ---------------------------------------------------------------- saving */

  const save = useCallback(
    async (options?: { blocking?: boolean }): Promise<boolean> => {
      const state = useEditorStore.getState();
      if (!options?.blocking && !state.dirty) return true;
      if (state.saveState === "conflict") return false;
      if (saveInFlight.current) {
        if (options?.blocking) {
          try {
            await saveInFlight.current;
          } catch {
            /* handled by the in-flight save */
          }
          return save();
        }
        return true;
      }

      const task = (async () => {
        state.beginSave();
        try {
          const current = useEditorStore.getState();
          const response = await api.patch(`/sites/${siteId}/pages/${pageId}`, {
            content: {
              schemaVersion: 1,
              pageId,
              settings: current.settings,
              blocks: current.blocks,
            },
            expectedVersion: current.version,
            label: options?.blocking ? "manual save" : "autosave",
          });
          useEditorStore.getState().markSaved(response.version ?? current.version + 1, response.title);
          return true;
        } catch (err: any) {
          if (err?.status === 409 && err?.code === "VERSION_CONFLICT") {
            const details = err?.details as { expected?: number; actual?: number } | undefined;
            useEditorStore.getState().setConflict({
              expected: details?.expected ?? useEditorStore.getState().version,
              actual: details?.actual ?? 0,
            });
          } else {
            useEditorStore.getState().failSave(err?.message ?? "Save failed");
          }
          return false;
        } finally {
          saveInFlight.current = null;
        }
      })();

      saveInFlight.current = task;
      const result = await task;
      if (!result && options?.blocking) push("error", "Changes could not be saved");
      return result;
    },
    [siteId, pageId, push],
  );

  useEffect(() => registerSave(save), [save]);

  // Debounced autosave whenever the document becomes dirty.
  useEffect(() => {
    if (!store.dirty || store.saveState === "conflict") return;
    if (autosaveTimer.current) clearTimeout(autosaveTimer.current);
    autosaveTimer.current = setTimeout(() => {
      save().catch(() => undefined);
    }, AUTOSAVE_DELAY_MS);
    return () => {
      if (autosaveTimer.current) clearTimeout(autosaveTimer.current);
    };
  }, [store.dirty, store.blocks, store.settings, store.saveState, save]);

  // Warn before closing with unsaved changes.
  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (useEditorStore.getState().dirty) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  /* ------------------------------------------------------------- shortcuts */

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        target &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable);
      const mod = event.metaKey || event.ctrlKey;
      const state = useEditorStore.getState();

      if (mod && event.key.toLowerCase() === "s") {
        event.preventDefault();
        save({ blocking: true });
        return;
      }
      if (typing) return;

      if (mod && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) state.redo();
        else state.undo();
        return;
      }
      if (mod && event.key.toLowerCase() === "y") {
        event.preventDefault();
        state.redo();
        return;
      }
      if (mod && event.key.toLowerCase() === "d") {
        event.preventDefault();
        state.duplicateSelected();
        return;
      }
      if (mod && event.key.toLowerCase() === "c") {
        state.copySelected();
        return;
      }
      if (mod && event.key.toLowerCase() === "v") {
        state.paste();
        return;
      }
      if ((event.key === "Delete" || event.key === "Backspace") && state.selectedId) {
        const selected = state.blocks;
        void selected;
        event.preventDefault();
        state.removeSelected();
        return;
      }
      if (event.key === "Escape") {
        state.select(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [save]);

  /* -------------------------------------------------------------- conflict */

  async function reloadServerVersion() {
    try {
      const page = await api.get(`/sites/${siteId}/pages/${pageId}`);
      const content = (page.content ?? {}) as { settings?: PageSettings; blocks?: ContentBlock[] };
      store.load({
        siteId,
        pageId: page.id,
        pageTitle: page.title,
        pageSlug: page.slug,
        version: page.version,
        pageStatus: page.status,
        isHomepage: Boolean(page.isHomepage),
        blocks: (content.blocks ?? []) as ContentBlock[],
        settings: { title: page.title, layout: "standard", ...(content.settings ?? {}) },
      });
      store.resetConflict();
      push("info", "Loaded the latest server version. Your local changes were discarded.");
    } catch (err: any) {
      push("error", err?.message ?? "Could not reload the page");
    }
  }

  async function keepMine() {
    setSavingNow(true);
    try {
      // Fetch the current server version, then explicitly overwrite with local content.
      const page = await api.get(`/sites/${siteId}/pages/${pageId}`);
      const current = useEditorStore.getState();
      await api.patch(`/sites/${siteId}/pages/${pageId}`, {
        content: { schemaVersion: 1, pageId, settings: current.settings, blocks: current.blocks },
        expectedVersion: page.version,
        label: "conflict resolution: kept local changes",
      });
      store.resetConflict();
      useEditorStore.getState().markSaved(page.version + 1);
      push("success", "Your version was saved over the server version");
    } catch (err: any) {
      push("error", err?.message ?? "Could not save your version");
    } finally {
      setSavingNow(false);
    }
  }

  /* ---------------------------------------------------------------- render */

  if (loading) {
    return (
      <div className="grid h-dvh place-items-center bg-[rgb(var(--surface-2))]">
        <div className="flex flex-col items-center gap-3">
          <Spinner className="size-6 text-brand-600" />
          <p className="text-sm text-[rgb(var(--text-muted))]">Opening the builder…</p>
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="grid h-dvh place-items-center bg-[rgb(var(--surface-2))] p-6">
        <div className="max-w-md text-center">
          <p className="text-sm font-medium text-red-600 dark:text-red-400">{loadError}</p>
          <div className="mt-4 flex justify-center gap-2">
            <Button onClick={loadAll}>Retry</Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-[rgb(var(--surface-2))]">
      <BuilderToolbar siteName={siteName} pages={pages} onOpenRevisions={() => setRevisionsOpen(true)} />
      <div className="flex min-h-0 flex-1">
        <LeftPanel />
        <div className="min-w-0 flex-1">
          <BuilderCanvas tokens={tokens} />
        </div>
        <Inspector />
      </div>

      <RevisionsDrawer open={revisionsOpen} onClose={() => setRevisionsOpen(false)} siteId={siteId} pageId={pageId} onRestored={loadAll} />

      <Modal
        open={store.saveState === "conflict"}
        onClose={() => undefined}
        title="Version conflict"
        footer={
          <>
            <Button onClick={reloadServerVersion}>Reload server version</Button>
            <Button variant="primary" loading={savingNow} onClick={keepMine}>
              Keep my changes
            </Button>
          </>
        }
      >
        <p className="text-sm leading-relaxed text-[rgb(var(--text-muted))]">
          This page was saved by someone else (or another session) while you were editing — the server is at version{" "}
          <strong className="text-[rgb(var(--text))]">{store.conflict?.actual ?? "?"}</strong> but your edits were based on version{" "}
          <strong className="text-[rgb(var(--text))]">{store.conflict?.expected ?? "?"}</strong>.
        </p>
        <p className="mt-3 text-sm leading-relaxed text-[rgb(var(--text-muted))]">
          Your local changes are preserved in the editor. <strong className="text-[rgb(var(--text))]">Reload</strong> discards them and
          shows the server version; <strong className="text-[rgb(var(--text))]">Keep my changes</strong> overwrites the server version
          with yours.
        </p>
      </Modal>
    </div>
  );
}