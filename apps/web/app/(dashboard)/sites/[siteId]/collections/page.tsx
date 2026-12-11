"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { api } from "@/lib/api";
import type { CollectionSummary } from "@/lib/types";
import { Badge, Button, Card, ConfirmDialog, EmptyState, Field, Input, Modal, Skeleton, Textarea, Toggle, formatDateTime, useToast } from "@/components/ui";

export default function CollectionsListPage() {
  const params = useParams<{ siteId: string }>();
  const siteId = params.siteId;
  const router = useRouter();
  const { push } = useToast();

  const [items, setItems] = useState<CollectionSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [siteSlug, setSiteSlug] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const [newOpen, setNewOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newSlug, setNewSlug] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newRoutes, setNewRoutes] = useState(false);
  const [creating, setCreating] = useState(false);

  const [deleting, setDeleting] = useState<CollectionSummary | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const load = useCallback(() => {
    setError(null);
    api
      .get(`/sites/${siteId}/collections?pageSize=100`)
      .then((json) => setItems(json.items ?? []))
      .catch((err) => {
        setError(err?.message ?? "Failed to load collections");
        setItems([]);
      });
    api
      .get(`/sites/${siteId}`)
      .then((json) => setSiteSlug(json.site?.slug ?? ""))
      .catch(() => undefined);
  }, [siteId]);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return (items ?? []).filter((item) => {
      if (!query) return true;
      return item.name.toLowerCase().includes(query) || item.slug.toLowerCase().includes(query);
    });
  }, [items, search]);

  async function createCollection() {
    setCreating(true);
    try {
      const created = (await api.post(`/sites/${siteId}/collections`, {
        name: newName.trim(),
        slug: newSlug.trim() || undefined,
        description: newDescription.trim() || undefined,
        hasRoutes: newRoutes,
      })) as CollectionSummary;
      push("success", `Collection "${created.name}" created`);
      setNewOpen(false);
      setNewName("");
      setNewSlug("");
      setNewDescription("");
      setNewRoutes(false);
      router.push(`/sites/${siteId}/collections/${created.id}`);
    } catch (err: any) {
      push("error", err?.message ?? "Could not create collection");
    } finally {
      setCreating(false);
    }
  }

  async function confirmDelete() {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      await api.del(`/sites/${siteId}/collections/${deleting.id}`);
      push("success", `"${deleting.name}" deleted`);
      setDeleting(null);
      load();
    } catch (err: any) {
      push("error", err?.message ?? "Delete failed");
      setDeleteBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Collections</h1>
          <p className="mt-1 text-sm text-[rgb(var(--text-muted))]">
            Structured content types (blog posts, products, team…). Entries have drafts and
            published snapshots — the public site only ever renders published entries.
          </p>
        </div>
        <Button variant="primary" onClick={() => setNewOpen(true)}>
          + New collection
        </Button>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search collections…" className="!w-64" aria-label="Search collections" />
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
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, index) => (
            <Skeleton key={index} className="h-24" />
          ))}
        </div>
      )}

      {items !== null && filtered.length === 0 && !error && (
        <EmptyState
          title={items.length === 0 ? "No collections yet" : "No collections match that search"}
          message={items.length === 0 ? "Create your first collection, define its fields, then publish entries and drop a Collection list block into any page." : undefined}
          action={
            items.length === 0 ? (
              <Button variant="primary" onClick={() => setNewOpen(true)}>
                Create collection
              </Button>
            ) : undefined
          }
        />
      )}

      {filtered.length > 0 && (
        <div className="space-y-3">
          {filtered.map((item) => (
            <Card key={item.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => router.push(`/sites/${siteId}/collections/${item.id}`)}
                    className="max-w-md truncate text-left font-medium hover:text-brand-600 hover:underline dark:hover:text-brand-300"
                    title="Open collection editor"
                  >
                    {item.name}
                  </button>
                  <span className="font-mono text-xs text-[rgb(var(--text-muted))]">/{item.slug}</span>
                  {item.hasRoutes ? <Badge tone="green">Routes on</Badge> : <Badge tone="neutral">Routes off</Badge>}
                  <Badge tone="blue">schema v{item.schemaVersion}</Badge>
                </div>
                {item.description && <p className="mt-1 max-w-2xl truncate text-xs text-[rgb(var(--text-muted))]">{item.description}</p>}
                <p className="mt-1 text-[11px] text-[rgb(var(--text-muted))]">
                  {item.entryCount} entr{item.entryCount === 1 ? "y" : "ies"} · {item.publishedCount} published · updated {formatDateTime(item.updatedAt)}
                  {item.hasRoutes && siteSlug ? (
                    <>
                      {" · "}
                      <a href={`/s/${siteSlug}/c/${item.slug}`} target="_blank" rel="noreferrer" className="text-brand-600 hover:underline dark:text-brand-300">
                        view public listing
                      </a>
                    </>
                  ) : null}
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Button className="!px-2.5 !py-1 text-[11px]" variant="primary" onClick={() => router.push(`/sites/${siteId}/collections/${item.id}`)}>
                  Edit
                </Button>
                <Button
                  className="!px-2.5 !py-1 text-[11px] !text-red-600 dark:!text-red-400"
                  onClick={() => {
                    setDeleting(item);
                    setDeleteBusy(false);
                  }}
                  title={item.entryCount > 0 ? "Deletes fields, entries and revisions too" : "Delete"}
                >
                  Delete
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* new collection */}
      <Modal
        open={newOpen}
        onClose={() => setNewOpen(false)}
        title="New collection"
        footer={
          <>
            <Button onClick={() => setNewOpen(false)}>Cancel</Button>
            <Button variant="primary" loading={creating} disabled={newName.trim().length < 2} onClick={createCollection}>
              Create collection
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label="Name">
            <Input
              value={newName}
              onChange={(e) => {
                setNewName(e.target.value);
                setNewSlug(
                  e.target.value
                    .toLowerCase()
                    .replace(/[^a-z0-9]+/g, "-")
                    .replace(/^-+|-+$/g, "")
                    .slice(0, 118),
                );
              }}
              maxLength={160}
              placeholder="Blog"
              autoFocus
            />
          </Field>
          <Field label="Slug" hint="Used in public URLs: /c/<slug>. Leave as generated or edit.">
            <Input value={newSlug} onChange={(e) => setNewSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))} maxLength={120} />
          </Field>
          <Field label="Description (optional)">
            <Textarea value={newDescription} onChange={(e) => setNewDescription(e.target.value)} rows={2} maxLength={500} />
          </Field>
          <label className="flex items-center justify-between text-xs">
            <span>
              <span className="font-medium">Enable public routes</span>
              <span className="block text-[rgb(var(--text-muted))]">Serve listing + entry pages at /c/&lt;slug&gt; on the published site</span>
            </span>
            <Toggle checked={newRoutes} onChange={setNewRoutes} label="Enable public routes" />
          </label>
        </div>
      </Modal>

      {/* delete confirmation */}
      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        onConfirm={confirmDelete}
        busy={deleteBusy}
        danger
        title="Delete collection"
        message={
          deleting
            ? `"${deleting.name}" and its schema will be permanently deleted${
                deleting.entryCount > 0 ? `, along with ${deleting.entryCount} entr${deleting.entryCount === 1 ? "y" : "ies"} and their revisions` : ""
              }. Pages using its list blocks will render nothing publicly.`
            : ""
        }
        confirmLabel="Delete"
      />
    </div>
  );
}
