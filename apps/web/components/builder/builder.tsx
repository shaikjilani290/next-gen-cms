"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ContentBlock, PageSettings } from "@yourcms/shared-types";
import { api, API_URL } from "@/lib/api";
import { useEditorStore, type MediaEntry } from "@/lib/editor/store";
import { registerSave, triggerSave } from "@/lib/editor/save-bridge";
import { BuilderCanvas } from "./canvas";
import { LeftPanel } from "./left-panel";
import { Inspector } from "./inspector";
import { BuilderToolbar } from "./toolbar";
import { RevisionsDrawer } from "./revisions";
import { Button, Modal, Spinner, useToast } from "@/components/ui";
import type { BuilderScope, ComponentDetail, DocumentSummary, PageSummary, PaletteBlock, PublishedComponentEntry, PublishedFormEntry, RenderCollection } from "@/lib/types";

const AUTOSAVE_DELAY_MS = 2000;

interface BuilderProps {
  siteId: string;
  scope: BuilderScope;
}

export function BuilderApp({ siteId, scope }: BuilderProps) {
  const { push } = useToast();
  const store = useEditorStore();

  const isDocument = scope.kind === "document";
  const documentKind = isDocument ? scope.documentKind : null;
  const isComponent = scope.kind === "component";
  const componentId = isComponent ? scope.componentId : "";
  const pageId = scope.kind === "page" ? scope.pageId : "";

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pages, setPages] = useState<PageSummary[]>([]);
  const [siteName, setSiteName] = useState("");
  const [siteSlug, setSiteSlug] = useState("");
  const [tokens, setTokens] = useState<Record<string, unknown> | null>(null);
  const [revisionsOpen, setRevisionsOpen] = useState(false);
  const [savingNow, setSavingNow] = useState(false);
  const [formsContext, setFormsContext] = useState<{ forms: Record<string, PublishedFormEntry>; formNames: Record<string, string> } | null>(null);
  const [collectionsContext, setCollectionsContext] = useState<{
    collections: Record<string, RenderCollection>;
    collectionNames: Record<string, string>;
  } | null>(null);

  const saveInFlight = useRef<Promise<boolean> | null>(null);
  const autosaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  /* --------------------------------------------------------------- loading */

  const loadDocumentIntoStore = useCallback(
    (summary: DocumentSummary, slug: string) => {
      store.load({
        siteId,
        pageId: `document-${summary.kind}`,
        pageTitle: summary.kind === "header" ? "Header" : "Footer",
        pageSlug: slug,
        version: summary.draftVersion ?? 0,
        pageStatus: summary.hasUnpublishedChanges ? "draft" : "published",
        isHomepage: false,
        blocks: (summary.draft?.blocks ?? []) as ContentBlock[],
        settings: { title: summary.kind, layout: "standard" },
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [siteId],
  );

  const loadPageIntoStore = useCallback(
    (page: any) => {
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
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [siteId],
  );

  const fetchDocument = useCallback(async (): Promise<DocumentSummary> => {
    return api.get(`/sites/${siteId}/documents/${documentKind}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [siteId, documentKind]);

  const loadComponentIntoStore = useCallback(
    (detail: ComponentDetail) => {
      store.load({
        siteId,
        pageId: detail.id,
        pageTitle: detail.name,
        pageSlug: "",
        version: detail.draftVersion ?? 0,
        pageStatus:
          detail.status === "archived"
            ? "archived"
            : detail.status === "published" && !detail.hasUnpublishedChanges
              ? "published"
              : "draft",
        isHomepage: false,
        blocks: (detail.blocks ?? []) as ContentBlock[],
        settings: { title: detail.name, layout: "standard" },
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [siteId],
  );

  const fetchComponent = useCallback(async (): Promise<ComponentDetail> => {
    return api.get(`/sites/${siteId}/components/${componentId}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [siteId, componentId]);

  const refreshPublishedMap = useCallback(() => {
    api
      .get(`/sites/${siteId}/components/published-map`)
      .then((map) => store.setComponentMap((map ?? {}) as Record<string, PublishedComponentEntry>))
      .catch(() => store.setComponentMap({}));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [siteId]);

  /**
   * Forms context for the canvas: the published-form map with PUBLIC KEYS
   * STRIPPED (canvas forms are preview mode — the trusted runtime never
   * submits real data from the editor) plus id→name labels for every
   * non-archived form so unpublished references show an actionable
   * placeholder instead of vanishing.
   */
  const refreshFormsContext = useCallback(() => {
    api
      .get(`/sites/${siteId}/forms/published-map`)
      .then((map) => {
        const forms: Record<string, PublishedFormEntry> = {};
        for (const [id, entry] of Object.entries((map ?? {}) as Record<string, PublishedFormEntry>)) {
          forms[id] = { ...entry, publicKey: null };
        }
        setFormsContext((previous) => ({ forms, formNames: previous?.formNames ?? {} }));
      })
      .catch(() => setFormsContext((previous) => ({ forms: {}, formNames: previous?.formNames ?? {} })));
    api
      .get(`/sites/${siteId}/forms?pageSize=100`)
      .then((json) => {
        const formNames: Record<string, string> = {};
        for (const item of json.items ?? []) {
          if (item.status !== "archived") formNames[item.id] = item.name;
        }
        setFormsContext((previous) => ({ forms: previous?.forms ?? {}, formNames }));
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [siteId]);

  /**
   * Collections context for the canvas: the render map (published entries
   * only) so collection-list blocks preview exactly what the public site
   * resolves, plus id→name labels for every collection — the builder-mode
   * signal that turns unresolved references into actionable placeholders.
   */
  const refreshCollectionsContext = useCallback(() => {
    api
      .get(`/sites/${siteId}/collections/render-map`)
      .then((map) => {
        const collections = (map ?? {}) as Record<string, RenderCollection>;
        const collectionNames: Record<string, string> = {};
        for (const [id, collection] of Object.entries(collections)) collectionNames[id] = collection.name;
        setCollectionsContext({ collections, collectionNames });
      })
      .catch(() => setCollectionsContext({ collections: {}, collectionNames: {} }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [siteId]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [docOrPage, paletteJson, site, styles] = await Promise.all([
        isDocument
          ? fetchDocument()
          : isComponent
            ? fetchComponent()
            : api.get(`/sites/${siteId}/pages/${pageId}`),
        api.get("/blocks/palette"),
        api.get(`/sites/${siteId}`),
        api.get(`/sites/${siteId}/theme/styles`).catch(() => null),
      ]);

      const siteData = (site.site ?? site) as { name?: string; slug?: string };
      setSiteName(siteData.name ?? "");
      setSiteSlug(siteData.slug ?? "");

      const palette = (paletteJson.items ?? []) as PaletteBlock[];
      store.setPalette(palette);

      const lightTokens = (styles?.tokens?.light ?? styles?.tokens) as Record<string, unknown> | undefined;
      setTokens(lightTokens && typeof lightTokens === "object" ? lightTokens : null);

      // Published component map: the canvas hydrates linked instances from it,
      // rendering exactly what the public site resolves (ADR-020).
      refreshPublishedMap();
      // Forms context: canvas renders published forms in preview mode (ADR-021).
      refreshFormsContext();
      // Collections context: canvas renders published entry data (ADR-022).
      refreshCollectionsContext();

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

      if (isDocument) {
        loadDocumentIntoStore(docOrPage as DocumentSummary, siteData.slug ?? "");
      } else if (isComponent) {
        loadComponentIntoStore(docOrPage as ComponentDetail);
      } else {
        loadPageIntoStore(docOrPage);
        // Page-scope extras: page switcher + theme layouts.
        api
          .get(`/sites/${siteId}/pages?pageSize=100`)
          .then((json) => setPages(json.items ?? []))
          .catch(() => undefined);
        api
          .get(`/sites/${siteId}/theme`)
          .then((themeBinding) => {
            const themeSlug = themeBinding?.theme?.slug ?? themeBinding?.binding?.themeSlug;
            if (!themeSlug) return;
            return api.get(`/themes/${themeSlug}`).then((detail) => {
              const layouts = (detail.layouts ?? []).map((layout: { id: string }) => layout.id);
              store.setLayouts(layouts);
            });
          })
          .catch(() => undefined);
      }
    } catch (err: any) {
      setLoadError(err?.message ?? "Failed to load the document");
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [siteId, pageId, documentKind, isDocument, componentId, isComponent, fetchDocument, fetchComponent, loadDocumentIntoStore, loadPageIntoStore, loadComponentIntoStore, refreshPublishedMap, refreshFormsContext, refreshCollectionsContext]);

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
          return save(options);
        }
        return true;
      }

      const task = (async () => {
        state.beginSave();
        try {
          const current = useEditorStore.getState();
          if (isComponent && componentId) {
            const detail = (await api.patch(`/sites/${siteId}/components/${componentId}`, {
              blocks: current.blocks,
              expectedVersion: current.version,
            })) as ComponentDetail;
            useEditorStore.getState().markSaved(detail.draftVersion ?? current.version + 1, detail.name);
            useEditorStore.setState({
              pageStatus:
                detail.status === "archived" ? "archived" : detail.status === "published" && !detail.hasUnpublishedChanges ? "published" : "draft",
            });
          } else if (isDocument && documentKind) {
            const summary = (await api.put(`/sites/${siteId}/documents/${documentKind}`, {
              draft: { blocks: current.blocks },
              expectedVersion: current.version,
              label: options?.blocking ? "manual save" : "autosave",
            })) as DocumentSummary;
            useEditorStore.getState().markSaved(summary.draftVersion ?? current.version + 1);
            useEditorStore.setState({ pageStatus: summary.hasUnpublishedChanges ? "draft" : "published" });
          } else {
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
          }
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
    [siteId, pageId, documentKind, isDocument, componentId, isComponent, push],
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

  /* ---------------------------------------------------- publish & preview */

  const publish = useCallback(async () => {
    // Always persist the latest draft before publishing.
    const saved = await triggerSave({ blocking: true });
    if (!saved && useEditorStore.getState().dirty) {
      push("error", "Could not save the draft — publish cancelled");
      return;
    }
    const state = useEditorStore.getState();
    if (state.saveState === "conflict" || state.saveState === "error") {
      push("error", "Resolve the save issue before publishing");
      return;
    }
    try {
      if (isComponent && componentId) {
        const detail = (await api.post(`/sites/${siteId}/components/${componentId}/publish`, {})) as ComponentDetail;
        refreshPublishedMap();
        useEditorStore.setState({ pageStatus: "published", dirty: false });
        useEditorStore.getState().markSaved(detail.draftVersion ?? state.version, detail.name);
        push("success", "Component published — linked instances now resolve the new version");
      } else if (isDocument && documentKind) {
        const summary = (await api.post(`/sites/${siteId}/documents/${documentKind}/publish`, {})) as DocumentSummary;
        useEditorStore.setState({ pageStatus: "published", dirty: false });
        useEditorStore.getState().markSaved(summary.draftVersion ?? state.version);
        push("success", `${documentKind === "header" ? "Header" : "Footer"} published to the live site`);
      } else {
        await api.post(`/sites/${siteId}/pages/${pageId}/publish`, {});
        // Publishing saves the page entity and the @VersionColumn increments on
        // every save — re-sync expectedVersion to avoid a false conflict on the
        // next autosave.
        const fresh = await api.get(`/sites/${siteId}/pages/${pageId}`);
        useEditorStore.setState({ pageStatus: "published", dirty: false });
        useEditorStore.getState().markSaved(fresh.version, fresh.title);
        push("success", "Page published");
      }
    } catch (err: any) {
      push("error", err?.message ?? "Publish failed");
    }
  }, [siteId, pageId, documentKind, isDocument, componentId, isComponent, push, refreshPublishedMap]);

  const preview = useCallback(async () => {
    try {
      if (isComponent) {
        // The component canvas IS the preview; there is no public URL yet.
        return;
      }
      if (isDocument) {
        // Document drafts are isolated: the preview always shows the published site.
        window.open(`${API_URL}/s/${siteSlug}`, "_blank", "noopener");
        return;
      }
      await triggerSave({ blocking: true });
      const link = await api.post(`/sites/${siteId}/pages/${pageId}/preview-link`, { expiresInMinutes: 120 });
      if (link?.url) window.open(link.url, "_blank", "noopener");
      else push("error", "Preview link unavailable");
    } catch (err: any) {
      push("error", err?.message ?? "Preview failed");
    }
  }, [siteId, pageId, siteSlug, isDocument, isComponent, push]);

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
      if (isDocument && documentKind) {
        loadDocumentIntoStore(await fetchDocument(), siteSlug);
      } else if (isComponent && componentId) {
        loadComponentIntoStore(await fetchComponent());
      } else {
        loadPageIntoStore(await api.get(`/sites/${siteId}/pages/${pageId}`));
      }
      store.resetConflict();
      push("info", "Loaded the latest server version. Your local changes were discarded.");
    } catch (err: any) {
      push("error", err?.message ?? "Could not reload the document");
    }
  }

  async function keepMine() {
    setSavingNow(true);
    try {
      // Fetch the current server version, then explicitly overwrite with local content.
      const current = useEditorStore.getState();
      if (isComponent && componentId) {
        const fresh = (await api.get(`/sites/${siteId}/components/${componentId}`)) as ComponentDetail;
        await api.patch(`/sites/${siteId}/components/${componentId}`, {
          blocks: current.blocks,
          expectedVersion: fresh.draftVersion,
        });
        refreshPublishedMap();
        store.resetConflict();
        useEditorStore.getState().markSaved((fresh.draftVersion ?? 0) + 1);
      } else if (isDocument && documentKind) {
        const fresh = (await api.get(`/sites/${siteId}/documents/${documentKind}`)) as DocumentSummary;
        await api.put(`/sites/${siteId}/documents/${documentKind}`, {
          draft: { blocks: current.blocks },
          expectedVersion: fresh.draftVersion,
          label: "conflict resolution: kept local changes",
        });
        store.resetConflict();
        useEditorStore.getState().markSaved((fresh.draftVersion ?? 0) + 1);
      } else {
        const fresh = await api.get(`/sites/${siteId}/pages/${pageId}`);
        await api.patch(`/sites/${siteId}/pages/${pageId}`, {
          content: { schemaVersion: 1, pageId, settings: current.settings, blocks: current.blocks },
          expectedVersion: fresh.version,
          label: "conflict resolution: kept local changes",
        });
        store.resetConflict();
        useEditorStore.getState().markSaved(fresh.version + 1);
      }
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

  const revisionsBase = isDocument
    ? `/sites/${siteId}/documents/${documentKind}`
    : isComponent
      ? `/sites/${siteId}/components/${componentId}`
      : `/sites/${siteId}/pages/${pageId}`;

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-[rgb(var(--surface-2))]">
      <BuilderToolbar
        siteName={siteName}
        scope={scope}
        pages={pages}
        onOpenRevisions={() => setRevisionsOpen(true)}
        onPublish={publish}
        onPreview={preview}
      />
      <div className="flex min-h-0 flex-1">
        <LeftPanel />
        <div className="min-w-0 flex-1">
          <BuilderCanvas tokens={tokens} formsContext={formsContext} collectionsContext={collectionsContext} />
        </div>
        <Inspector scope={scope} />
      </div>

      <RevisionsDrawer open={revisionsOpen} onClose={() => setRevisionsOpen(false)} basePath={revisionsBase} onRestored={loadAll} />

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
          This {isDocument ? documentKind : "page"} was saved by someone else (or another session) while you were editing — the server
          is at version <strong className="text-[rgb(var(--text))]">{store.conflict?.actual ?? "?"}</strong> but your edits were based
          on version <strong className="text-[rgb(var(--text))]">{store.conflict?.expected ?? "?"}</strong>.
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