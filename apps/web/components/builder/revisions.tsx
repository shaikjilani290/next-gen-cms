"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { DocumentRevision } from "@/lib/types";
import { Badge, Button, EmptyState, Modal, Skeleton, formatDateTime, useToast } from "@/components/ui";

const KIND_TONES: Record<string, "neutral" | "green" | "amber" | "blue"> = {
  autosave: "neutral",
  manual: "blue",
  create: "blue",
  update: "neutral",
  publish: "green",
  restore: "amber",
  theme: "amber",
};

interface RevisionsDrawerProps {
  open: boolean;
  onClose: () => void;
  /**
   * API path prefix of the revisioned resource:
   * `/sites/:siteId/pages/:pageId`, `/sites/:siteId/documents/:kind`,
   * `/sites/:siteId/components/:componentId`, `/sites/:siteId/forms/:formId`
   * or `/sites/:siteId/collections/:collectionId/entries/:entryId`.
   */
  basePath: string;
  onRestored: () => void | Promise<void>;
}

/** Revision payloads differ per resource: pages/documents/components store
 *  {blocks}, collection entries store {data, slug}. The preview adapts. */
type RevisionSummary =
  | { kind: "blocks"; count: number }
  | { kind: "entry"; fields: number; slug?: string }
  | { kind: "unknown" };

export function RevisionsDrawer({ open, onClose, basePath, onRestored }: RevisionsDrawerProps) {
  const { push } = useToast();
  const [revisions, setRevisions] = useState<DocumentRevision[] | null>(null);
  const [preview, setPreview] = useState<{ revision: DocumentRevision; summary: RevisionSummary } | null>(null);
  const [restoring, setRestoring] = useState<string | null>(null);

  const load = useCallback(() => {
    setRevisions(null);
    api
      .get(`${basePath}/revisions`)
      .then((json) => setRevisions(json.items ?? []))
      .catch((err) => {
        push("error", err?.message ?? "Could not load revisions");
        setRevisions([]);
      });
  }, [basePath, push]);

  useEffect(() => {
    if (open) load();
  }, [open, load]);

  // Page revisions carry the change type in `kind`; document revisions carry it
  // in `changeKind` (their `kind` is the document kind: header/footer/styles).
  const changeType = (row: DocumentRevision): string => row.changeKind ?? row.kind ?? "autosave";

  async function restore(revision: DocumentRevision) {
    setRestoring(revision.id);
    try {
      await api.post(`${basePath}/revisions/${revision.id}/restore`, {});
      push("success", `Revision #${revision.revisionNumber} restored into the draft`);
      setPreview(null);
      onClose();
      await onRestored();
    } catch (err: any) {
      push("error", err?.message ?? "Restore failed");
    } finally {
      setRestoring(null);
    }
  }

  async function openPreview(revision: DocumentRevision) {
    try {
      const full = await api.get(`${basePath}/revisions/${revision.id}`);
      const content = full?.content as { blocks?: unknown[]; data?: Record<string, unknown>; slug?: string } | null | undefined;
      let summary: RevisionSummary;
      if (Array.isArray(content?.blocks)) {
        summary = { kind: "blocks", count: content.blocks.length };
      } else if (content?.data && typeof content.data === "object") {
        summary = { kind: "entry", fields: Object.keys(content.data).length, slug: content.slug };
      } else {
        summary = { kind: "unknown" };
      }
      setPreview({ revision: full, summary });
    } catch (err: any) {
      push("error", err?.message ?? "Could not load revision content");
    }
  }

  if (!open) return null;

  return (
    <>
      <div className="fixed inset-0 z-50 bg-black/30" onClick={onClose} aria-hidden />
      <aside className="surface fixed right-0 top-0 z-50 flex h-dvh w-96 max-w-full flex-col border-l shadow-2xl" role="dialog" aria-label="Revision history">
        <div className="flex items-center justify-between border-b border-[rgb(var(--border))] px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold">Revision history</h2>
            <p className="text-xs text-[rgb(var(--text-muted))]">Newest 100 snapshots</p>
          </div>
          <button onClick={onClose} className="rounded p-1.5 text-[rgb(var(--text-muted))] hover:bg-[rgb(var(--surface-3))]" aria-label="Close">
            <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto scrollbar-thin p-3">
          {revisions === null && (
            <div className="space-y-2">
              {Array.from({ length: 6 }).map((_, index) => (
                <Skeleton key={index} className="h-14" />
              ))}
            </div>
          )}
          {revisions !== null && revisions.length === 0 && (
            <EmptyState title="No revisions yet" message="Snapshots appear here as you save, publish and restore." />
          )}
          <ol className="space-y-2">
            {(revisions ?? []).map((revision) => {
              const type = changeType(revision);
              return (
                <li key={revision.id} className="rounded-lg border border-[rgb(var(--border))] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium">#{revision.revisionNumber}</span>
                    <Badge tone={KIND_TONES[type] ?? "neutral"}>{type}</Badge>
                  </div>
                  {revision.label && (
                    <p className="mt-1 truncate text-xs text-[rgb(var(--text-muted))]" title={revision.label}>
                      {revision.label}
                    </p>
                  )}
                  <p className="mt-1 text-[11px] text-[rgb(var(--text-muted))]">{formatDateTime(revision.createdAt)}</p>
                  <div className="mt-2.5 flex gap-1.5">
                    <Button className="!px-2.5 !py-1 text-[11px]" onClick={() => openPreview(revision)}>
                      Preview
                    </Button>
                    <Button className="!px-2.5 !py-1 text-[11px]" variant="primary" loading={restoring === revision.id} onClick={() => restore(revision)}>
                      Restore
                    </Button>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      </aside>

      <Modal
        open={preview !== null}
        onClose={() => setPreview(null)}
        title={preview ? `Revision #${preview.revision.revisionNumber}` : ""}
        footer={
          <>
            <Button onClick={() => setPreview(null)}>Close</Button>
            {preview && (
              <Button variant="primary" loading={restoring === preview.revision.id} onClick={() => restore(preview.revision)}>
                Restore this revision
              </Button>
            )}
          </>
        }
      >
        {preview && (
          <div className="space-y-2 text-sm">
            <p>
              <span className="text-[rgb(var(--text-muted))]">Change:</span> {changeType(preview.revision)}
            </p>
            <p>
              <span className="text-[rgb(var(--text-muted))]">Created:</span> {formatDateTime(preview.revision.createdAt)}
            </p>
            {preview.revision.label && (
              <p>
                <span className="text-[rgb(var(--text-muted))]">Label:</span> {preview.revision.label}
              </p>
            )}
            <p>
              {preview.summary.kind === "blocks" && (
                <>
                  <span className="text-[rgb(var(--text-muted))]">Top-level blocks:</span> {preview.summary.count}
                </>
              )}
              {preview.summary.kind === "entry" && (
                <>
                  <span className="text-[rgb(var(--text-muted))]">Fields:</span> {preview.summary.fields}
                  {preview.summary.slug ? (
                    <>
                      {" · "}
                      <span className="text-[rgb(var(--text-muted))]">Slug:</span>{" "}
                      <span className="font-mono text-xs">{preview.summary.slug}</span>
                    </>
                  ) : null}
                </>
              )}
              {preview.summary.kind === "unknown" && (
                <>
                  <span className="text-[rgb(var(--text-muted))]">Content:</span> snapshot stored
                </>
              )}
            </p>
            <p className="rounded-lg border border-[rgb(var(--border))] bg-[rgb(var(--surface-2))] px-3 py-2 text-xs text-[rgb(var(--text-muted))]">
              Restoring copies this snapshot into your working draft. The published site is not affected until you publish.
            </p>
          </div>
        )}
      </Modal>
    </>
  );
}