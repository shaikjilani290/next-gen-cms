"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { BASE_CSS, renderBlocks } from "@yourcms/renderer";
import { tokensToCss } from "@yourcms/design-tokens";
import type { ContentBlock } from "@yourcms/shared-types";
import { Modal, Spinner } from "@/components/ui";
import { API_URL } from "@/lib/api";
import type { MediaEntry } from "@/lib/editor/store";
import type { PublishedFormEntry } from "@/lib/types";

interface ComponentPreviewModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  blocks: ContentBlock[] | null;
  tokens: Record<string, unknown> | null;
  mediaMap?: Record<string, MediaEntry>;
  loading?: boolean;
  /**
   * Forms context for block trees containing form blocks. Entries must carry
   * `publicKey: null` (preview mode) so rendered forms never submit for real
   * from a preview — the trusted runtime shows an inline notice instead.
   */
  forms?: Record<string, PublishedFormEntry>;
  formNames?: Record<string, string>;
}

/**
 * Renders arbitrary block trees through the canonical renderer inside a
 * scoped iframe (BASE_CSS + design tokens) — the same pipeline the public
 * site and the builder canvas use. Shared by the component library page, the
 * builder's Components/Sections tabs and the form editor preview.
 */
export function ComponentPreviewModal({ open, onClose, title, blocks, tokens, mediaMap, loading = false, forms, formNames }: ComponentPreviewModalProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");

  const tokensCss = useMemo(() => {
    if (!tokens) return "";
    try {
      return tokensToCss(tokens as never);
    } catch {
      return "";
    }
  }, [tokens]);

  const html = useMemo(() => {
    if (!blocks || blocks.length === 0) return "";
    try {
      return renderBlocks(blocks, {
        resolveMedia: (id: string) => mediaMap?.[id] ?? null,
        baseUrl: typeof window !== "undefined" ? window.location.origin : "",
        forms,
        formNames,
      });
    } catch {
      return "<p>Preview unavailable</p>";
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blocks, mediaMap, forms, formNames]);

  useEffect(() => {
    if (!open) return;
    const doc = iframeRef.current?.contentDocument;
    if (!doc) return;
    doc.open();
    doc.write(
      `<!doctype html><html lang="en"><head><meta charset="utf-8" />` +
        `<style>${BASE_CSS}</style><style>${tokensCss}</style>` +
        // Trusted form runtime (platform-owned): preview-mode forms bind to an
        // inline "preview only" notice instead of submitting anywhere.
        `<script defer src="${API_URL}/form-runtime.js"></script>` +
        `</head><body><div id="yc-preview-root">${html}</div></body></html>`,
    );
    doc.close();
  }, [open, html, tokensCss]);

  return (
    <Modal open={open} onClose={onClose} title={title} wide>
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-[rgb(var(--text-muted))]">
            Rendered through the canonical renderer with this site&apos;s published tokens.
          </p>
          <div className="flex overflow-hidden rounded-md border border-[rgb(var(--border))]" role="group" aria-label="Preview device">
            {(["desktop", "mobile"] as const).map((option) => (
              <button
                key={option}
                onClick={() => setDevice(option)}
                className={`px-2.5 py-1 text-[10px] font-medium capitalize ${
                  device === option ? "bg-brand-600 text-white" : "text-[rgb(var(--text-muted))] hover:bg-[rgb(var(--surface-3))]"
                }`}
                aria-pressed={device === option}
              >
                {option}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="grid h-72 place-items-center">
            <Spinner className="size-6 text-brand-600" />
          </div>
        ) : (
          <div className="flex justify-center overflow-hidden rounded-lg border border-[rgb(var(--border))] bg-white">
            <iframe
              ref={iframeRef}
              title={`${title} preview`}
              className="border-0 bg-white"
              style={{ width: device === "mobile" ? 390 : "100%", height: 480 }}
            />
          </div>
        )}

        {blocks !== null && blocks.length === 0 && !loading && (
          <p className="rounded-lg border border-dashed border-[rgb(var(--border))] px-3 py-4 text-center text-xs text-[rgb(var(--text-muted))]">
            This component has no blocks yet — open it in the builder to add content.
          </p>
        )}
      </div>
    </Modal>
  );
}