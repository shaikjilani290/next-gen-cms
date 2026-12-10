"use client";

import { useParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import type { MediaFileItem, MediaFolder, MediaUsage } from "@/lib/types";
import { Badge, Button, Card, ConfirmDialog, EmptyState, Field, Input, Modal, Select, Skeleton, formatBytes, formatDate, useToast } from "@/components/ui";

export default function MediaLibraryPage() {
  const params = useParams<{ siteId: string }>();
  const siteId = params.siteId;
  const { push } = useToast();

  const [items, setItems] = useState<MediaFileItem[] | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize] = useState(30);
  const [usage, setUsage] = useState<MediaUsage | null>(null);
  const [folders, setFolders] = useState<MediaFolder[]>([]);
  const [folderId, setFolderId] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [view, setView] = useState<"grid" | "list">("grid");
  const [error, setError] = useState<string | null>(null);

  const [uploading, setUploading] = useState(0);
  const [dragOver, setDragOver] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const [editing, setEditing] = useState<MediaFileItem | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editAlt, setEditAlt] = useState("");
  const [editFolder, setEditFolder] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const [deleting, setDeleting] = useState<MediaFileItem | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [newFolderParent, setNewFolderParent] = useState("");
  const [folderBusy, setFolderBusy] = useState(false);

  const load = useCallback(() => {
    setError(null);
    const query = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
    if (folderId !== "all") query.set("folderId", folderId);
    if (search.trim()) query.set("search", search.trim());
    api
      .get(`/sites/${siteId}/media?${query.toString()}`)
      .then((json) => {
        setItems(json.items ?? []);
        setTotal(json.total ?? 0);
        if (json.usage) setUsage(json.usage);
      })
      .catch((err) => {
        setError(err?.message ?? "Failed to load media");
        setItems([]);
      });
    api
      .get(`/sites/${siteId}/media/folders`)
      .then((json) => setFolders(json.items ?? []))
      .catch(() => setFolders([]));
  }, [siteId, page, pageSize, folderId, search]);

  useEffect(load, [load]);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  async function uploadFiles(files: FileList | File[]) {
    const list = Array.from(files);
    if (list.length === 0) return;
    setUploading(list.length);
    for (const file of list) {
      const form = new FormData();
      form.append("file", file);
      if (folderId !== "all" && folderId !== "root") form.append("folderId", folderId);
      try {
        await api.upload(`/sites/${siteId}/media/upload`, form);
      } catch (err: any) {
        push("error", `${file.name}: ${err?.message ?? "upload failed"}`);
      } finally {
        setUploading((count) => Math.max(0, count - 1));
      }
    }
    push("success", `${list.length} file(s) processed`);
    load();
    if (fileInput.current) fileInput.current.value = "";
  }

  function openEdit(file: MediaFileItem) {
    setEditing(file);
    setEditTitle(file.title ?? "");
    setEditAlt(file.altText ?? "");
    setEditFolder(file.folderId ?? "");
  }

  async function saveEdit() {
    if (!editing) return;
    setSavingEdit(true);
    try {
      await api.patch(`/sites/${siteId}/media/${editing.id}`, {
        title: editTitle || null,
        altText: editAlt || null,
        folderId: editFolder || null,
      });
      push("success", "File updated");
      setEditing(null);
      load();
    } catch (err: any) {
      push("error", err?.message ?? "Update failed");
    } finally {
      setSavingEdit(false);
    }
  }

  async function confirmDelete() {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      await api.del(`/sites/${siteId}/media/${deleting.id}`);
      push("success", "File deleted");
      setDeleting(null);
      load();
    } catch (err: any) {
      push("error", err?.message ?? "Delete failed");
    } finally {
      setDeleteBusy(false);
    }
  }

  async function createFolder() {
    setFolderBusy(true);
    try {
      await api.post(`/sites/${siteId}/media/folders`, { name: newFolderName.trim(), parentId: newFolderParent || undefined });
      push("success", "Folder created");
      setNewFolderOpen(false);
      setNewFolderName("");
      setNewFolderParent("");
      load();
    } catch (err: any) {
      push("error", err?.message ?? "Folder creation failed");
    } finally {
      setFolderBusy(false);
    }
  }

  async function deleteFolder(folder: MediaFolder) {
    try {
      await api.del(`/sites/${siteId}/media/folders/${folder.id}`);
      push("info", `Folder "${folder.name}" removed (files moved to root)`);
      if (folderId === folder.id) setFolderId("all");
      load();
    } catch (err: any) {
      push("error", err?.message ?? "Folder delete failed");
    }
  }

  const usedPercent = usage ? Math.min(100, Math.round((usage.usedBytes / Math.max(1, usage.quotaBytes)) * 100)) : 0;

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Media library</h1>
          <p className="mt-1 text-sm text-[rgb(var(--text-muted))]">Images and documents for this website.</p>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => setNewFolderOpen(true)}>+ Folder</Button>
          <Button variant="primary" onClick={() => fileInput.current?.click()} disabled={uploading > 0}>
            {uploading > 0 ? `Uploading ${uploading}…` : "Upload files"}
          </Button>
          <input ref={fileInput} type="file" multiple accept="image/*,application/pdf,text/csv,text/plain,application/zip" className="hidden" onChange={(e) => { if (e.target.files) uploadFiles(e.target.files); }} />
        </div>
      </div>

      {usage && (
        <Card className="mb-5 p-4">
          <div className="flex items-center justify-between text-sm">
            <span className="font-medium">Storage</span>
            <span className="text-[rgb(var(--text-muted))]">
              {formatBytes(usage.usedBytes)} of {formatBytes(usage.quotaBytes)} ({usedPercent}%)
            </span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-[rgb(var(--surface-3))]">
            <div className={`h-full rounded-full ${usedPercent > 90 ? "bg-red-500" : usedPercent > 70 ? "bg-amber-500" : "bg-brand-600"}`} style={{ width: `${usedPercent}%` }} />
          </div>
        </Card>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Select value={folderId} onChange={(e) => { setFolderId(e.target.value); setPage(1); }} className="!w-48" aria-label="Folder filter">
          <option value="all">All folders</option>
          <option value="root">Root (no folder)</option>
          {folders.map((folder) => (
            <option key={folder.id} value={folder.id}>
              {folder.name}
            </option>
          ))}
        </Select>
        <Input
          value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          placeholder="Search by name or title…"
          className="!w-64"
          aria-label="Search media"
        />
        <div className="ml-auto flex overflow-hidden rounded-lg border border-[rgb(var(--border))]">
          {(["grid", "list"] as const).map((mode) => (
            <button
              key={mode}
              onClick={() => setView(mode)}
              className={`px-3 py-1.5 text-sm capitalize ${view === mode ? "bg-brand-600/10 font-medium text-brand-700 dark:text-brand-300" : "text-[rgb(var(--text-muted))] hover:bg-[rgb(var(--surface-3))]"}`}
              aria-pressed={view === mode}
            >
              {mode}
            </button>
          ))}
        </div>
      </div>

      {folders.length > 0 && folderId === "all" && (
        <div className="mb-4 flex flex-wrap gap-1.5">
          {folders.map((folder) => (
            <span key={folder.id} className="inline-flex items-center gap-1 rounded-full border border-[rgb(var(--border))] bg-[rgb(var(--surface))] px-2.5 py-1 text-xs">
              <button onClick={() => { setFolderId(folder.id); setPage(1); }} className="hover:underline">
                {folder.name}
              </button>
              <button onClick={() => deleteFolder(folder)} className="text-[rgb(var(--text-muted))] hover:text-red-500" aria-label={`Delete folder ${folder.name}`}>
                ×
              </button>
            </span>
          ))}
        </div>
      )}

      {error && (
        <div className="mb-4 rounded-lg border border-red-400/40 bg-red-500/10 px-4 py-3 text-sm text-red-600 dark:text-red-400">{error}</div>
      )}

      <div
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => { e.preventDefault(); setDragOver(false); if (e.dataTransfer.files) uploadFiles(e.dataTransfer.files); }}
        className={`rounded-xl transition-colors ${dragOver ? "ring-2 ring-brand-500 bg-brand-500/5" : ""}`}
      >
        {items === null && !error && (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-5">
            {Array.from({ length: 10 }).map((_, index) => (
              <Skeleton key={index} className="h-36" />
            ))}
          </div>
        )}

        {items !== null && items.length === 0 && !error && (
          <EmptyState
            title="No media files"
            message="Drag and drop images anywhere in this area, or use the Upload button. 25 MB per image, 10 MB per document."
          />
        )}

        {items !== null && items.length > 0 && view === "grid" && (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-5">
            {items.map((file) => (
              <Card key={file.id} className="group overflow-hidden">
                <button className="block w-full" onClick={() => openEdit(file)} title="Edit details">
                  {file.mimeType.startsWith("image/") ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={file.url} alt={file.altText ?? file.fileName} className="h-28 w-full object-cover" loading="lazy" />
                  ) : (
                    <div className="grid h-28 w-full place-items-center bg-[rgb(var(--surface-3))] text-xs text-[rgb(var(--text-muted))]">
                      {file.mimeType.split("/").pop()?.toUpperCase()}
                    </div>
                  )}
                </button>
                <div className="p-2.5">
                  <p className="truncate text-xs font-medium" title={file.fileName}>{file.title || file.fileName}</p>
                  <p className="mt-0.5 truncate text-[10px] text-[rgb(var(--text-muted))]">
                    {formatBytes(file.sizeBytes)} · {formatDate(file.createdAt)}
                  </p>
                  <div className="mt-2 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                    <Button className="!px-2 !py-1 text-[10px]" onClick={() => openEdit(file)}>Edit</Button>
                    <Button className="!px-2 !py-1 text-[10px] !text-red-600 dark:!text-red-400" onClick={() => setDeleting(file)}>Delete</Button>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}

        {items !== null && items.length > 0 && view === "list" && (
          <Card className="overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[rgb(var(--border))] text-left text-xs uppercase tracking-wider text-[rgb(var(--text-muted))]">
                  <th className="px-4 py-3 font-medium">File</th>
                  <th className="hidden px-4 py-3 font-medium sm:table-cell">Type</th>
                  <th className="px-4 py-3 font-medium">Size</th>
                  <th className="hidden px-4 py-3 font-medium md:table-cell">Dimensions</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {items.map((file) => (
                  <tr key={file.id} className="border-b border-[rgb(var(--border))] last:border-0 hover:bg-[rgb(var(--surface-2))]">
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2.5">
                        {file.mimeType.startsWith("image/") ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={file.url} alt="" className="size-8 rounded object-cover" loading="lazy" />
                        ) : (
                          <div className="grid size-8 place-items-center rounded bg-[rgb(var(--surface-3))] text-[9px] text-[rgb(var(--text-muted))]">
                            {file.mimeType.split("/").pop()?.slice(0, 4).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="truncate font-medium">{file.title || file.fileName}</p>
                          <p className="truncate text-xs text-[rgb(var(--text-muted))]">{file.fileName}</p>
                        </div>
                      </div>
                    </td>
                    <td className="hidden px-4 py-2.5 sm:table-cell">
                      <Badge>{file.mimeType}</Badge>
                    </td>
                    <td className="px-4 py-2.5 text-[rgb(var(--text-muted))]">{formatBytes(file.sizeBytes)}</td>
                    <td className="hidden px-4 py-2.5 text-[rgb(var(--text-muted))] md:table-cell">
                      {file.width && file.height ? `${file.width}×${file.height}` : "—"}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex justify-end gap-1.5">
                        <Button className="!px-2.5 !py-1 text-xs" onClick={() => openEdit(file)}>Edit</Button>
                        <Button className="!px-2.5 !py-1 text-xs !text-red-600 dark:!text-red-400" onClick={() => setDeleting(file)}>Delete</Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
      </div>

      {totalPages > 1 && (
        <div className="mt-5 flex items-center justify-between text-sm">
          <span className="text-[rgb(var(--text-muted))]">
            Page {page} of {totalPages} · {total} files
          </span>
          <div className="flex gap-2">
            <Button disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
            <Button disabled={page >= totalPages} onClick={() => setPage(page + 1)}>Next</Button>
          </div>
        </div>
      )}

      {/* edit modal */}
      <Modal
        open={editing !== null}
        onClose={() => setEditing(null)}
        title="File details"
        footer={
          <>
            <Button onClick={() => setEditing(null)}>Cancel</Button>
            <Button variant="primary" loading={savingEdit} onClick={saveEdit}>
              Save
            </Button>
          </>
        }
      >
        {editing && (
          <div className="space-y-4">
            {editing.mimeType.startsWith("image/") && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={editing.url} alt={editing.altText ?? ""} className="max-h-48 w-full rounded-lg object-contain bg-[rgb(var(--surface-3))]" />
            )}
            <Field label="File name">
              <Input value={editing.fileName} disabled />
            </Field>
            <Field label="Title" hint="Optional display name.">
              <Input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} maxLength={500} />
            </Field>
            <Field label="Alt text" hint="Describe the image for accessibility and SEO.">
              <Input value={editAlt} onChange={(e) => setEditAlt(e.target.value)} maxLength={500} />
            </Field>
            <Field label="Folder">
              <Select value={editFolder} onChange={(e) => setEditFolder(e.target.value)}>
                <option value="">Root</option>
                {folders.map((folder) => (
                  <option key={folder.id} value={folder.id}>
                    {folder.name}
                  </option>
                ))}
              </Select>
            </Field>
            <p className="text-xs text-[rgb(var(--text-muted))]">
              {formatBytes(editing.sizeBytes)}
              {editing.width && editing.height ? ` · ${editing.width}×${editing.height}` : ""} · uploaded {formatDate(editing.createdAt)}
            </p>
          </div>
        )}
      </Modal>

      {/* new folder */}
      <Modal
        open={newFolderOpen}
        onClose={() => setNewFolderOpen(false)}
        title="New folder"
        footer={
          <>
            <Button onClick={() => setNewFolderOpen(false)}>Cancel</Button>
            <Button variant="primary" loading={folderBusy} disabled={!newFolderName.trim()} onClick={createFolder}>
              Create
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Name">
            <Input value={newFolderName} onChange={(e) => setNewFolderName(e.target.value)} placeholder="Brand assets" maxLength={191} autoFocus />
          </Field>
          <Field label="Parent folder (optional)">
            <Select value={newFolderParent} onChange={(e) => setNewFolderParent(e.target.value)}>
              <option value="">Root</option>
              {folders.map((folder) => (
                <option key={folder.id} value={folder.id}>
                  {folder.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </Modal>

      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        onConfirm={confirmDelete}
        busy={deleteBusy}
        danger
        title="Delete file"
        message={`"${deleting?.fileName}" will be removed from storage and any page still referencing it will lose the image.`}
        confirmLabel="Delete"
      />
    </div>
  );
}