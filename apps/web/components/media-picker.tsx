"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import type { MediaFileItem, MediaFolder, MediaUsage } from "@/lib/types";
import { Badge, Button, ConfirmDialog, EmptyState, Field, Input, Modal, Select, Skeleton, formatBytes, useToast } from "@/components/ui";

interface MediaPickerProps {
  siteId: string;
  open: boolean;
  onClose: () => void;
  onSelect: (file: MediaFileItem) => void;
}

/**
 * Reusable media picker: browse the site library, search, and upload new
 * files. Used by the builder inspector (image/media props) and the media page.
 */
export function MediaPicker({ siteId, open, onClose, onSelect }: MediaPickerProps) {
  const { push } = useToast();
  const [items, setItems] = useState<MediaFileItem[] | null>(null);
  const [folders, setFolders] = useState<MediaFolder[]>([]);
  const [folderId, setFolderId] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [uploading, setUploading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const load = useCallback(() => {
    const query = new URLSearchParams({ pageSize: "60" });
    if (folderId !== "all") query.set("folderId", folderId);
    if (search.trim()) query.set("search", search.trim());
    setItems(null);
    api
      .get(`/sites/${siteId}/media?${query.toString()}`)
      .then((json) => setItems(json.items ?? []))
      .catch((err) => {
        push("error", err?.message ?? "Failed to load media");
        setItems([]);
      });
  }, [siteId, folderId, search, push]);

  useEffect(() => {
    if (!open) return;
    load();
    api
      .get(`/sites/${siteId}/media/folders`)
      .then((json) => setFolders(json.items ?? []))
      .catch(() => setFolders([]));
  }, [open, load, siteId]);

  async function upload(files: FileList | null) {
    if (!files || files.length === 0) return;
    setUploading(true);
    let uploaded = 0;
    for (const file of Array.from(files)) {
      const form = new FormData();
      form.append("file", file);
      if (folderId !== "all" && folderId !== "root") form.append("folderId", folderId);
      try {
        await api.upload(`/sites/${siteId}/media/upload`, form);
        uploaded += 1;
      } catch (err: any) {
        push("error", `${file.name}: ${err?.message ?? "upload failed"}`);
      }
    }
    setUploading(false);
    if (uploaded > 0) {
      push("success", `${uploaded} file(s) uploaded`);
      load();
    }
    if (fileInput.current) fileInput.current.value = "";
  }

  if (!open) return null;

  return (
    <Modal open={open} onClose={onClose} title="Media library" wide>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Select value={folderId} onChange={(e) => setFolderId(e.target.value)} className="!w-44" aria-label="Folder">
            <option value="all">All files</option>
            <option value="root">Root only</option>
            {folders.map((folder) => (
              <option key={folder.id} value={folder.id}>
                {folder.name}
              </option>
            ))}
          </Select>
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search files…" className="!w-48" aria-label="Search" />
          <div className="ml-auto flex gap-2">
            <input ref={fileInput} type="file" multiple accept="image/*,application/pdf,text/plain" className="hidden" onChange={(e) => upload(e.target.files)} />
            <Button variant="primary" loading={uploading} onClick={() => fileInput.current?.click()}>
              Upload
            </Button>
          </div>
        </div>

        <div
          className="min-h-64 overflow-y-auto scrollbar-thin rounded-lg border border-[rgb(var(--border))] p-3"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            upload(e.dataTransfer.files);
          }}
        >
          {items === null && (
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
              {Array.from({ length: 8 }).map((_, index) => (
                <Skeleton key={index} className="h-24" />
              ))}
            </div>
          )}
          {items !== null && items.length === 0 && <p className="py-10 text-center text-sm text-[rgb(var(--text-muted))]">No files. Drag images here or use Upload.</p>}
          {items !== null && items.length > 0 && (
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
              {items.map((file) => (
                <button
                  key={file.id}
                  className="group rounded-lg border border-[rgb(var(--border))] p-1.5 text-left hover:border-brand-500"
                  onClick={() => {
                    onSelect(file);
                    onClose();
                  }}
                  title={file.fileName}
                >
                  {file.mimeType.startsWith("image/") ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={file.url} alt={file.altText ?? file.fileName} className="h-20 w-full rounded object-cover" loading="lazy" />
                  ) : (
                    <div className="grid h-20 w-full place-items-center rounded bg-[rgb(var(--surface-3))] text-xs text-[rgb(var(--text-muted))]">
                      {file.mimeType.split("/").pop()}
                    </div>
                  )}
                  <p className="mt-1.5 truncate text-[11px]">{file.fileName}</p>
                  <p className="truncate text-[10px] text-[rgb(var(--text-muted))]">{formatBytes(file.sizeBytes)}</p>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}