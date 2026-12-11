"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { FORM_TEMPLATES } from "@/lib/form-templates";
import type { FormDetail, FormSummary } from "@/lib/types";
import { Badge, Button, Card, ConfirmDialog, EmptyState, Field, Input, Modal, Select, Skeleton, formatDateTime, useToast } from "@/components/ui";

function StatusBadge({ item }: { item: FormSummary }) {
  if (item.status === "archived") return <Badge tone="red">Archived</Badge>;
  if (item.status === "published") {
    return item.hasUnpublishedChanges ? <Badge tone="amber">Draft changes</Badge> : <Badge tone="green">Published</Badge>;
  }
  return <Badge tone="neutral">Draft</Badge>;
}

export default function FormsListPage() {
  const params = useParams<{ siteId: string }>();
  const siteId = params.siteId;
  const router = useRouter();
  const { push } = useToast();

  const [items, setItems] = useState<FormSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [busyId, setBusyId] = useState<string | null>(null);

  const [newOpen, setNewOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [templateId, setTemplateId] = useState("");
  const [creating, setCreating] = useState(false);

  const [deleting, setDeleting] = useState<FormSummary | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const load = useCallback(() => {
    setError(null);
    api
      .get(`/sites/${siteId}/forms?pageSize=100`)
      .then((json) => setItems(json.items ?? []))
      .catch((err) => {
        setError(err?.message ?? "Failed to load forms");
        setItems([]);
      });
  }, [siteId]);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return (items ?? []).filter((item) => {
      if (statusFilter !== "all" && item.status !== statusFilter) return false;
      if (!query) return true;
      return item.name.toLowerCase().includes(query);
    });
  }, [items, search, statusFilter]);

  async function createForm() {
    setCreating(true);
    try {
      const template = FORM_TEMPLATES.find((entry) => entry.id === templateId);
      const created = (await api.post(`/sites/${siteId}/forms`, {
        name: newName.trim() || template?.name || "Untitled form",
        fields: template?.fields ?? [],
        settings: template?.settings ?? null,
      })) as FormDetail;
      push("success", `Form "${created.name}" created`);
      setNewOpen(false);
      setNewName("");
      setTemplateId("");
      router.push(`/sites/${siteId}/forms/${created.id}`);
    } catch (err: any) {
      push("error", err?.message ?? "Could not create form");
    } finally {
      setCreating(false);
    }
  }

  async function duplicate(item: FormSummary) {
    setBusyId(item.id);
    try {
      const copy = (await api.post(`/sites/${siteId}/forms/${item.id}/duplicate`, {})) as FormDetail;
      push("success", `Duplicated as "${copy.name}"`);
      load();
    } catch (err: any) {
      push("error", err?.message ?? "Duplicate failed");
    } finally {
      setBusyId(null);
    }
  }

  async function toggleArchive(item: FormSummary) {
    setBusyId(item.id);
    try {
      const endpoint = item.status === "archived" ? "unarchive" : "archive";
      await api.post(`/sites/${siteId}/forms/${item.id}/${endpoint}`, {});
      push("success", item.status === "archived" ? `"${item.name}" restored` : `"${item.name}" archived — live forms fall back safely`);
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
      await api.del(`/sites/${siteId}/forms/${deleting.id}`);
      push("success", `"${deleting.name}" deleted`);
      setDeleting(null);
      load();
    } catch (err: any) {
      if (err?.status === 409 && err?.code === "FORM_IN_USE") {
        const details = err?.details as { submissionCount?: number; references?: { name: string }[] } | undefined;
        const bits: string[] = [];
        if (details?.submissionCount) bits.push(`${details.submissionCount} submission(s)`);
        if (details?.references?.length) bits.push(`${details.references.length} page reference(s)`);
        push("error", `Cannot delete — still holds ${bits.join(" and ") || "references"}. Archive it instead.`);
      } else {
        push("error", err?.message ?? "Delete failed");
      }
      setDeleteBusy(false);
    }
  }

  const totalSubmissions = (items ?? []).reduce((sum, item) => sum + item.submissionCount, 0);

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Forms</h1>
          <p className="mt-1 text-sm text-[rgb(var(--text-muted))]">
            Collect submissions from published pages. Only published forms accept submissions —
            drafts and archived forms fall back safely on live sites.
            {items !== null && items.length > 0 && (
              <>
                {" "}
                <span className="font-medium text-[rgb(var(--text))]">{totalSubmissions} submission{totalSubmissions === 1 ? "" : "s"} total</span>
              </>
            )}
          </p>
        </div>
        <Button variant="primary" onClick={() => setNewOpen(true)}>
          + New form
        </Button>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search forms…" className="!w-64" aria-label="Search forms" />
        <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="!w-40" aria-label="Filter by status">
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
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, index) => (
            <Skeleton key={index} className="h-20" />
          ))}
        </div>
      )}

      {items !== null && filtered.length === 0 && !error && (
        <EmptyState
          title={items.length === 0 ? "No forms yet" : "No forms match those filters"}
          message={items.length === 0 ? "Start from a template or a blank form, then drop the Form block into any page." : undefined}
          action={
            items.length === 0 ? (
              <Button variant="primary" onClick={() => setNewOpen(true)}>
                Create form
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
                <button
                  onClick={() => router.push(`/sites/${siteId}/forms/${item.id}`)}
                  className="block max-w-md truncate text-left font-medium hover:text-brand-600 hover:underline dark:hover:text-brand-300"
                  title="Open form editor"
                >
                  {item.name}
                </button>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[rgb(var(--text-muted))]">
                  <StatusBadge item={item} />
                  <span>
                    {item.fieldCount} field{item.fieldCount === 1 ? "" : "s"} · {item.submissionCount} submission{item.submissionCount === 1 ? "" : "s"} ·
                    draft v{item.draftVersion}
                    {item.status !== "draft" ? ` · published v${item.publishedVersion}` : ""}
                  </span>
                  <span>Updated {formatDateTime(item.updatedAt)}</span>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Button className="!px-2.5 !py-1 text-[11px]" variant="primary" onClick={() => router.push(`/sites/${siteId}/forms/${item.id}`)}>
                  Edit
                </Button>
                <Button className="!px-2.5 !py-1 text-[11px]" loading={busyId === item.id} onClick={() => duplicate(item)}>
                  Duplicate
                </Button>
                <Button className="!px-2.5 !py-1 text-[11px]" loading={busyId === item.id} onClick={() => toggleArchive(item)}>
                  {item.status === "archived" ? "Unarchive" : "Archive"}
                </Button>
                <Button
                  className="!px-2.5 !py-1 text-[11px] !text-red-600 dark:!text-red-400"
                  onClick={() => {
                    setDeleting(item);
                    setDeleteBusy(false);
                  }}
                  title={item.submissionCount > 0 ? "Has submissions — deletion will be blocked" : "Delete"}
                >
                  Delete
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* new form */}
      <Modal
        open={newOpen}
        onClose={() => setNewOpen(false)}
        title="New form"
        footer={
          <>
            <Button onClick={() => setNewOpen(false)}>Cancel</Button>
            <Button variant="primary" loading={creating} onClick={createForm} disabled={!newName.trim() && !templateId}>
              Create form
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label="Template (optional)">
            <Select value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
              <option value="">Blank form</option>
              {FORM_TEMPLATES.map((template) => (
                <option key={template.id} value={template.id}>
                  {template.name}
                </option>
              ))}
            </Select>
          </Field>
          {templateId && (
            <p className="rounded-lg border border-[rgb(var(--border))] bg-[rgb(var(--surface-2))] px-3 py-2 text-xs text-[rgb(var(--text-muted))]">
              {FORM_TEMPLATES.find((entry) => entry.id === templateId)?.description}
            </p>
          )}
          <Field label="Name" hint="Prefilled from the template when you pick one.">
            <Input value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={160} placeholder="Contact form" autoFocus />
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
        title="Delete form"
        message={
          deleting
            ? `"${deleting.name}" will be permanently deleted${
                deleting.submissionCount > 0
                  ? `. It holds ${deleting.submissionCount} submission(s) — deletion will be blocked; archive it instead.`
                  : deleting.fieldCount > 0
                    ? ". Pages referencing it will show an empty form block until you remove them."
                    : "."
              }`
            : ""
        }
        confirmLabel="Delete"
      />
    </div>
  );
}