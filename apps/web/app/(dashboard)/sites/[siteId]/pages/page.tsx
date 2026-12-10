"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { PageSummary, Site } from "@/lib/types";
import { Badge, Button, Card, ConfirmDialog, EmptyState, Field, Input, Modal, Skeleton, formatDateTime, useToast } from "@/components/ui";

export default function PagesPage() {
  const params = useParams<{ siteId: string }>();
  const siteId = params.siteId;
  const router = useRouter();
  const { push } = useToast();

  const [site, setSite] = useState<Site | null>(null);
  const [pages, setPages] = useState<PageSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newSlug, setNewSlug] = useState("");
  const [creating, setCreating] = useState(false);

  const [deleting, setDeleting] = useState<PageSummary | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    api
      .get(`/sites/${siteId}`)
      .then((json) => setSite((json.site ?? json) as Site))
      .catch((err) => setError(err?.message ?? "Failed to load website"));
    api
      .get(`/sites/${siteId}/pages?pageSize=100`)
      .then((json) => setPages(json.items ?? []))
      .catch((err) => setError(err?.message ?? "Failed to load pages"));
  }, [siteId]);

  useEffect(load, [load]);

  async function createPage() {
    setCreating(true);
    try {
      const page = await api.post(`/sites/${siteId}/pages`, {
        title: newTitle.trim(),
        slug: newSlug.trim() || undefined,
      });
      push("success", `Page "${page.title}" created`);
      setCreateOpen(false);
      setNewTitle("");
      setNewSlug("");
      router.push(`/sites/${siteId}/builder/${page.id}`);
    } catch (err: any) {
      push("error", err?.message ?? "Could not create page");
    } finally {
      setCreating(false);
    }
  }

  async function toggleHomepage(page: PageSummary) {
    setBusyId(page.id);
    try {
      await api.patch(`/sites/${siteId}/pages/${page.id}`, { isHomepage: !page.isHomepage });
      push("success", !page.isHomepage ? `"${page.title}" is now the homepage` : "Homepage flag cleared");
      load();
    } catch (err: any) {
      push("error", err?.message ?? "Update failed");
    } finally {
      setBusyId(null);
    }
  }

  async function publishPage(page: PageSummary) {
    setBusyId(page.id);
    try {
      await api.post(`/sites/${siteId}/pages/${page.id}/publish`, {});
      push("success", `"${page.title}" published`);
      load();
    } catch (err: any) {
      push("error", err?.message ?? "Publish failed");
    } finally {
      setBusyId(null);
    }
  }

  async function unpublishPage(page: PageSummary) {
    setBusyId(page.id);
    try {
      await api.post(`/sites/${siteId}/pages/${page.id}/unpublish`, {});
      push("info", `"${page.title}" unpublished`);
      load();
    } catch (err: any) {
      push("error", err?.message ?? "Unpublish failed");
    } finally {
      setBusyId(null);
    }
  }

  async function deletePage() {
    if (!deleting) return;
    setBusyId(deleting.id);
    try {
      await api.del(`/sites/${siteId}/pages/${deleting.id}`);
      push("success", `"${deleting.title}" deleted`);
      setDeleting(null);
      load();
    } catch (err: any) {
      push("error", err?.message ?? "Delete failed");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Pages</h1>
          <p className="mt-1 text-sm text-[rgb(var(--text-muted))]">
            {site ? (
              <>
                {site.name} · <span className="font-mono">/{site.slug}</span>
              </>
            ) : (
              "Loading website…"
            )}
          </p>
        </div>
        <div className="flex gap-2">
          {site?.published && (
            <a href={`http://localhost:4100/s/${site.slug}`} target="_blank" rel="noreferrer">
              <Button>
                View site
                <svg className="size-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14 21 3" />
                </svg>
              </Button>
            </a>
          )}
          <Button variant="primary" onClick={() => setCreateOpen(true)}>
            + New page
          </Button>
        </div>
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-400/40 bg-red-500/10 px-4 py-3 text-sm text-red-600 dark:text-red-400">{error}</div>
      )}

      {pages === null && !error && (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-16" />
          ))}
        </div>
      )}

      {pages !== null && pages.length === 0 && !error && (
        <EmptyState
          title="No pages yet"
          message="Create a page, or install a theme to generate a full starter website."
          action={
            <div className="flex gap-2">
              <Button variant="primary" onClick={() => setCreateOpen(true)}>
                New page
              </Button>
              <Link href={`/sites/${siteId}/themes`}>
                <Button>Browse themes</Button>
              </Link>
            </div>
          }
        />
      )}

      {pages !== null && pages.length > 0 && (
        <Card className="overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[rgb(var(--border))] text-left text-xs uppercase tracking-wider text-[rgb(var(--text-muted))]">
                <th className="px-4 py-3 font-medium">Page</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="hidden px-4 py-3 font-medium md:table-cell">Updated</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {pages.map((page) => (
                <tr key={page.id} className="border-b border-[rgb(var(--border))] last:border-0 hover:bg-[rgb(var(--surface-2))]">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <Link href={`/sites/${siteId}/builder/${page.id}`} className="font-medium hover:text-brand-600 hover:underline dark:hover:text-brand-300">
                        {page.title}
                      </Link>
                      {page.isHomepage && <Badge tone="blue">Home</Badge>}
                    </div>
                    <p className="mt-0.5 font-mono text-xs text-[rgb(var(--text-muted))]">{page.slug}</p>
                  </td>
                  <td className="px-4 py-3">
                    {page.status === "published" ? <Badge tone="green">Published</Badge> : <Badge>{page.status}</Badge>}
                  </td>
                  <td className="hidden px-4 py-3 text-[rgb(var(--text-muted))] md:table-cell">{formatDateTime(page.updatedAt)}</td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1.5">
                      <Button
                        className="!px-2.5 !py-1.5 text-xs"
                        loading={busyId === page.id}
                        onClick={() => (page.status === "published" ? unpublishPage(page) : publishPage(page))}
                      >
                        {page.status === "published" ? "Unpublish" : "Publish"}
                      </Button>
                      <Button className="!px-2.5 !py-1.5 text-xs" onClick={() => toggleHomepage(page)} disabled={page.isHomepage || busyId === page.id}>
                        Set home
                      </Button>
                      <Button className="!px-2.5 !py-1.5 text-xs" onClick={() => router.push(`/sites/${siteId}/builder/${page.id}`)}>
                        Edit
                      </Button>
                      <Button
                        className="!px-2.5 !py-1.5 text-xs !text-red-600 dark:!text-red-400"
                        onClick={() => setDeleting(page)}
                        disabled={page.isHomepage}
                        title={page.isHomepage ? "The homepage cannot be deleted" : "Delete page"}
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

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="New page"
        footer={
          <>
            <Button onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button variant="primary" loading={creating} disabled={newTitle.trim().length < 1} onClick={createPage}>
              Create and open builder
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Title">
            <Input
              value={newTitle}
              onChange={(e) => {
                setNewTitle(e.target.value);
                setNewSlug(
                  e.target.value
                    .toLowerCase()
                    .replace(/[^a-z0-9]+/g, "-")
                    .replace(/^-+|-+$/g, "")
                    .slice(0, 80),
                );
              }}
              placeholder="About us"
              autoFocus
            />
          </Field>
          <Field label="Slug" hint="Leave as generated, or edit the path.">
            <Input value={newSlug} onChange={(e) => setNewSlug(e.target.value)} placeholder="/about-us" />
          </Field>
        </div>
      </Modal>

      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        onConfirm={deletePage}
        busy={busyId === deleting?.id}
        danger
        title="Delete page"
        message={`"${deleting?.title}" will be archived. Published visitors will get a 404 for this path.`}
        confirmLabel="Delete page"
      />
    </div>
  );
}