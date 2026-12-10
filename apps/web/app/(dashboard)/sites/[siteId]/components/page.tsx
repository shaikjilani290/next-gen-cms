"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import type { ContentBlock } from "@yourcms/shared-types";
import { api } from "@/lib/api";
import type { ComponentDetail, ComponentSummary } from "@/lib/types";
import type { MediaEntry } from "@/lib/editor/store";
import { ComponentPreviewModal } from "@/components/component-preview-modal";
import { Badge, Button, Card, ConfirmDialog, EmptyState, Field, Input, Modal, Select, Skeleton, Textarea, formatDateTime, useToast } from "@/components/ui";

type ViewMode = "grid" | "list";

function StatusBadge({ item }: { item: ComponentSummary }) {
  if (item.status === "archived") return <Badge tone="red">Archived</Badge>;
  if (item.status === "published") {
    return item.hasUnpublishedChanges ? <Badge tone="amber">Draft changes</Badge> : <Badge tone="green">Published</Badge>;
  }
  return <Badge tone="neutral">Draft</Badge>;
}

export default function ComponentsLibraryPage() {
  const params = useParams<{ siteId: string }>();
  const siteId = params.siteId;
  const router = useRouter();
  const { push } = useToast();

  const [items, setItems] = useState<ComponentSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [view, setView] = useState<ViewMode>("grid");
  const [busyId, setBusyId] = useState<string | null>(null);

  const [tokens, setTokens] = useState<Record<string, unknown> | null>(null);
  const [mediaMap, setMediaMap] = useState<Record<string, MediaEntry>>({});
  const [preview, setPreview] = useState<{ title: string; blocks: ContentBlock[] | null } | null>(null);

  const [newOpen, setNewOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newCategory, setNewCategory] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newTags, setNewTags] = useState("");
  const [creating, setCreating] = useState(false);

  const [deleting, setDeleting] = useState<ComponentSummary | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const load = useCallback(() => {
    setError(null);
    api
      .get(`/sites/${siteId}/components?pageSize=100`)
      .then((json) => setItems(json.items ?? []))
      .catch((err) => {
        setError(err?.message ?? "Failed to load components");
        setItems([]);
      });
  }, [siteId]);

  useEffect(() => {
    load();
  }, [load]);

  // Preview assets: design tokens + media map (loaded once, shared by all previews).
  useEffect(() => {
    api
      .get(`/sites/${siteId}/theme/styles`)
      .then((styles) => {
        const light = (styles?.tokens?.light ?? styles?.tokens) as Record<string, unknown> | undefined;
        if (light && typeof light === "object") setTokens(light);
      })
      .catch(() => undefined);
    api
      .get(`/sites/${siteId}/media?pageSize=100`)
      .then((json) => {
        const map: Record<string, MediaEntry> = {};
        for (const entry of json.items ?? []) {
          map[entry.id] = { url: entry.url, alt: entry.altText, width: entry.width, height: entry.height };
        }
        setMediaMap(map);
      })
      .catch(() => undefined);
  }, [siteId]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const item of items ?? []) if (item.category) set.add(item.category);
    return [...set].sort();
  }, [items]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return (items ?? []).filter((item) => {
      if (categoryFilter !== "all" && item.category !== categoryFilter) return false;
      if (statusFilter !== "all" && item.status !== statusFilter) return false;
      if (!query) return true;
      return (
        item.name.toLowerCase().includes(query) ||
        (item.description ?? "").toLowerCase().includes(query) ||
        item.category.toLowerCase().includes(query) ||
        item.tags.some((tag) => tag.toLowerCase().includes(query))
      );
    });
  }, [items, search, categoryFilter, statusFilter]);

  async function openPreview(item: ComponentSummary) {
    setPreview({ title: item.name, blocks: null });
    try {
      const detail = (await api.get(`/sites/${siteId}/components/${item.id}`)) as ComponentDetail;
      // Preview what the public site would render: published first, draft fallback.
      const blocks = ((detail.publishedBlocks ?? detail.blocks) ?? []) as ContentBlock[];
      setPreview({ title: item.name, blocks });
    } catch (err: any) {
      push("error", err?.message ?? "Could not load preview");
      setPreview(null);
    }
  }

  async function publish(item: ComponentSummary) {
    setBusyId(item.id);
    try {
      await api.post(`/sites/${siteId}/components/${item.id}/publish`, {});
      push("success", `"${item.name}" published — linked instances now resolve the new version`);
      load();
    } catch (err: any) {
      push("error", err?.message ?? "Publish failed");
    } finally {
      setBusyId(null);
    }
  }

  async function toggleArchive(item: ComponentSummary) {
    setBusyId(item.id);
    try {
      const endpoint = item.status === "archived" ? "unarchive" : "archive";
      await api.post(`/sites/${siteId}/components/${item.id}/${endpoint}`, {});
      push("success", item.status === "archived" ? `"${item.name}" restored` : `"${item.name}" archived — live instances fall back safely`);
      load();
    } catch (err: any) {
      push("error", err?.message ?? "Action failed");
    } finally {
      setBusyId(null);
    }
  }

  async function confirmDelete() {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      await api.del(`/sites/${siteId}/components/${deleting.id}`);
      push("success", `"${deleting.name}" deleted`);
      setDeleting(null);
      load();
    } catch (err: any) {
      if (err?.status === 409 && err?.code === "COMPONENT_IN_USE") {
        const usage = (err?.details?.usage ?? []) as { name: string; type: string }[];
        push("error", `Still used in ${usage.length} place${usage.length === 1 ? "" : "s"} — detach or archive first`);
      } else {
        push("error", err?.message ?? "Delete failed");
      }
      setDeleteBusy(false);
    }
  }

  async function createComponent() {
    setCreating(true);
    try {
      const seedBlock = {
        id: `seed-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
        type: "heading",
        version: 1,
        props: {
          text: "New component",
          level: 2,
          align: "center",
          size: "lg",
          tone: "default",
          weight: "bold",
          balance: false,
          gradient: false,
          underlineAccent: false,
        },
      };
      const created = (await api.post(`/sites/${siteId}/components`, {
        name: newName.trim(),
        category: newCategory.trim() || "general",
        description: newDescription.trim() || null,
        tags: newTags.split(",").map((tag) => tag.trim()).filter(Boolean).slice(0, 12),
        blocks: [seedBlock],
      })) as ComponentDetail;
      push("success", `"${created.name}" created — opening the component builder`);
      setNewOpen(false);
      setNewName("");
      setNewCategory("");
      setNewDescription("");
      setNewTags("");
      router.push(`/sites/${siteId}/builder/component/${created.id}`);
    } catch (err: any) {
      push("error", err?.message ?? "Could not create component");
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Components</h1>
          <p className="mt-1 text-sm text-[rgb(var(--text-muted))]">
            Reusable block trees. Pages insert them as linked instances (they follow the latest publish) or independent copies.
          </p>
        </div>
        <div className="flex gap-2">
          <div className="flex overflow-hidden rounded-lg border border-[rgb(var(--border))]" role="group" aria-label="View mode">
            {(["grid", "list"] as const).map((mode) => (
              <button
                key={mode}
                onClick={() => setView(mode)}
                className={`px-3 py-1.5 text-xs font-medium capitalize ${
                  view === mode ? "bg-brand-600 text-white" : "text-[rgb(var(--text-muted))] hover:bg-[rgb(var(--surface-3))]"
                }`}
                aria-pressed={view === mode}
              >
                {mode}
              </button>
            ))}
          </div>
          <Button variant="primary" onClick={() => setNewOpen(true)}>
            + New component
          </Button>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search components…"
          className="!w-64"
          aria-label="Search components"
        />
        <Select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="!w-40" aria-label="Filter by category">
          <option value="all">All categories</option>
          {categories.map((category) => (
            <option key={category} value={category}>
              {category}
            </option>
          ))}
        </Select>
        <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="!w-36" aria-label="Filter by status">
          <option value="all">All statuses</option>
          <option value="draft">Draft</option>
          <option value="published">Published</option>
          <option value="archived">Archived</option>
        </Select>
        {items !== null && (
          <span className="text-xs text-[rgb(var(--text-muted))]">
            {filtered.length} of {items.length}
          </span>
        )}
      </div>

      {error && (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-red-400/40 bg-red-500/10 px-4 py-3 text-sm text-red-600 dark:text-red-400">
          {error}
          <Button className="!px-2.5 !py-1 text-xs" onClick={load}>
            Retry
          </Button>
        </div>
      )}

      {items === null && !error && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, index) => (
            <Skeleton key={index} className="h-44" />
          ))}
        </div>
      )}

      {items !== null && filtered.length === 0 && !error && (
        <EmptyState
          title={items.length === 0 ? "No components yet" : "No components match those filters"}
          message={
            items.length === 0
              ? "Create one here, or select any block in the builder and use “Save as comp.” to turn it into a reusable component."
              : undefined
          }
          action={
            items.length === 0 ? (
              <Button variant="primary" onClick={() => setNewOpen(true)}>
                Create component
              </Button>
            ) : undefined
          }
        />
      )}

      {filtered.length > 0 && view === "grid" && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((item) => (
            <Card key={item.id} className="flex flex-col p-4">
              <div className="flex items-start justify-between gap-2">
                <button
                  onClick={() => router.push(`/sites/${siteId}/builder/component/${item.id}`)}
                  className="min-w-0 text-left"
                  title="Open in component builder"
                >
                  <h3 className="truncate font-medium hover:text-brand-600 hover:underline dark:hover:text-brand-300">{item.name}</h3>
                </button>
                <StatusBadge item={item} />
              </div>
              {item.description && <p className="mt-1 line-clamp-2 text-xs text-[rgb(var(--text-muted))]">{item.description}</p>}
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <Badge tone="blue">{item.category}</Badge>
                {item.tags.slice(0, 3).map((tag) => (
                  <span key={tag} className="rounded-full bg-[rgb(var(--surface-3))] px-2 py-0.5 text-[10px] text-[rgb(var(--text-muted))]">
                    {tag}
                  </span>
                ))}
              </div>
              <p className="mt-3 text-[11px] text-[rgb(var(--text-muted))]">
                {item.blockCount} block{item.blockCount === 1 ? "" : "s"} · used {item.usageCount}× · draft v{item.draftVersion}
                {item.status !== "draft" ? ` · published v${item.publishedVersion}` : ""}
              </p>
              <p className="text-[11px] text-[rgb(var(--text-muted))]">Updated {formatDateTime(item.updatedAt)}</p>
              <div className="mt-3 flex flex-wrap gap-1.5 border-t border-[rgb(var(--border))] pt-3">
                <Button className="!px-2.5 !py-1 text-[11px]" onClick={() => openPreview(item)}>
                  Preview
                </Button>
                {item.status !== "published" || item.hasUnpublishedChanges ? (
                  <Button className="!px-2.5 !py-1 text-[11px]" variant="primary" loading={busyId === item.id} onClick={() => publish(item)}>
                    Publish
                  </Button>
                ) : null}
                <Button className="!px-2.5 !py-1 text-[11px]" loading={busyId === item.id} onClick={() => toggleArchive(item)}>
                  {item.status === "archived" ? "Unarchive" : "Archive"}
                </Button>
                <Button
                  className="!px-2.5 !py-1 text-[11px] !text-red-600 dark:!text-red-400"
                  onClick={() => {
                    setDeleting(item);
                    setDeleteBusy(false);
                  }}
                  title={item.usageCount > 0 ? `Used in ${item.usageCount} place(s) — delete will be blocked` : "Delete"}
                >
                  Delete
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {filtered.length > 0 && view === "list" && (
        <Card className="overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[rgb(var(--border))] text-left text-xs uppercase tracking-wider text-[rgb(var(--text-muted))]">
                <th className="px-4 py-3 font-medium">Component</th>
                <th className="hidden px-4 py-3 font-medium md:table-cell">Status</th>
                <th className="px-4 py-3 font-medium">Used</th>
                <th className="hidden px-4 py-3 font-medium lg:table-cell">Updated</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((item) => (
                <tr key={item.id} className="border-b border-[rgb(var(--border))] last:border-0 hover:bg-[rgb(var(--surface-2))]">
                  <td className="px-4 py-3">
                    <button
                      onClick={() => router.push(`/sites/${siteId}/builder/component/${item.id}`)}
                      className="block max-w-64 truncate text-left font-medium hover:text-brand-600 hover:underline"
                    >
                      {item.name}
                    </button>
                    <span className="text-xs text-[rgb(var(--text-muted))]">
                      {item.category} · {item.blockCount} blocks
                    </span>
                  </td>
                  <td className="hidden px-4 py-3 md:table-cell">
                    <StatusBadge item={item} />
                  </td>
                  <td className="px-4 py-3 text-[rgb(var(--text-muted))]">{item.usageCount}×</td>
                  <td className="hidden px-4 py-3 text-[rgb(var(--text-muted))] lg:table-cell">{formatDateTime(item.updatedAt)}</td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1.5">
                      <Button className="!px-2 !py-1 text-[11px]" onClick={() => openPreview(item)}>
                        Preview
                      </Button>
                      {item.status !== "published" || item.hasUnpublishedChanges ? (
                        <Button className="!px-2 !py-1 text-[11px]" variant="primary" loading={busyId === item.id} onClick={() => publish(item)}>
                          Publish
                        </Button>
                      ) : null}
                      <Button className="!px-2 !py-1 text-[11px]" loading={busyId === item.id} onClick={() => toggleArchive(item)}>
                        {item.status === "archived" ? "Restore" : "Archive"}
                      </Button>
                      <Button
                        className="!px-2 !py-1 text-[11px] !text-red-600 dark:!text-red-400"
                        onClick={() => {
                          setDeleting(item);
                          setDeleteBusy(false);
                        }}
                      >
                        Delete
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {/* new component */}
      <Modal
        open={newOpen}
        onClose={() => setNewOpen(false)}
        title="New component"
        footer={
          <>
            <Button onClick={() => setNewOpen(false)}>Cancel</Button>
            <Button variant="primary" loading={creating} disabled={newName.trim().length < 2} onClick={createComponent}>
              Create and open builder
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-xs text-[rgb(var(--text-muted))]">
            Starts from an editable heading block. You can also save any block selection from the page builder as a component.
          </p>
          <Field label="Name">
            <Input value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={160} placeholder="Team card" autoFocus />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Category">
              <Input value={newCategory} onChange={(e) => setNewCategory(e.target.value)} maxLength={80} placeholder="general" list="component-categories" />
            </Field>
            <Field label="Tags (comma separated)">
              <Input value={newTags} onChange={(e) => setNewTags(e.target.value)} maxLength={200} placeholder="team, cards" />
            </Field>
          </div>
          <datalist id="component-categories">
            {categories.map((category) => (
              <option key={category} value={category} />
            ))}
          </datalist>
          <Field label="Description (optional)">
            <Textarea value={newDescription} onChange={(e) => setNewDescription(e.target.value)} rows={2} maxLength={191} />
          </Field>
        </div>
      </Modal>

      {/* delete confirmation */}
      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        onConfirm={confirmDelete}
        busy={deleteBusy}
        danger
        title="Delete component"
        message={
          deleting
            ? `"${deleting.name}" will be permanently deleted${
                deleting.usageCount > 0
                  ? `. It is referenced in ${deleting.usageCount} place(s) — deletion will be blocked until those instances are detached or the pages are updated.`
                  : "."
              }`
            : ""
        }
        confirmLabel="Delete"
      />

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