"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { BASE_CSS, renderBlocks } from "@yourcms/renderer";
import { tokensToCss } from "@yourcms/design-tokens";
import type { ContentBlock } from "@yourcms/shared-types";

/**
 * Live token preview for the global styles editor: a same-origin iframe
 * rendering real sample blocks through the canonical renderer with the draft
 * token CSS applied — exactly the pipeline published pages use (ADR-016/018).
 */

const SAMPLE_BLOCKS: ContentBlock[] = [
  {
    id: "stylesSampleHead1",
    type: "heading",
    version: 1,
    props: { text: "Your brand, everywhere", level: 2, align: "left", tone: "default", size: "lg", weight: "bold", balance: false, gradient: false, underlineAccent: false },
  },
  {
    id: "stylesSamplePara1",
    type: "paragraph",
    version: 1,
    props: {
      text: "These tokens drive colors, typography and spacing across every published page. Tune the draft here, then publish when it looks right.",
      size: "md",
      align: "left",
      tone: "muted",
      lead: false,
      maxWidth: "prose",
      allowMarkdown: false,
    },
  },
  { id: "stylesSampleBadg1", type: "badge", version: 1, props: { text: "Accent pill", tone: "accent", dot: true } },
  { id: "stylesSampleBtn01", type: "cta-button", version: 1, props: { label: "Primary action", href: "#styles-preview", variant: "primary", size: "md", align: "left", icon: "" } },
];

export function StylesPreview({ tokens }: { tokens: Record<string, unknown> | null }) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const booted = useRef(false);
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");

  const css = useMemo(() => {
    if (!tokens) return "";
    try {
      return tokensToCss(tokens as never);
    } catch {
      return "";
    }
  }, [tokens]);

  const html = useMemo(() => {
    try {
      return renderBlocks(SAMPLE_BLOCKS, { resolveMedia: () => null, baseUrl: "" });
    } catch {
      return "<p>Preview unavailable</p>";
    }
  }, []);

  useEffect(() => {
    const doc = iframeRef.current?.contentDocument;
    if (!doc || booted.current) return;
    doc.open();
    doc.write(
      `<!doctype html><html lang="en"><head><meta charset="utf-8" /><style>${BASE_CSS}</style><style id="yc-styles-tokens">${css}</style></head><body><main id="yc-styles-root">${html}</main></body></html>`,
    );
    doc.close();
    booted.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!booted.current) return;
    const doc = iframeRef.current?.contentDocument;
    const styleEl = doc?.getElementById("yc-styles-tokens");
    if (styleEl && styleEl.textContent !== css) styleEl.textContent = css;
  }, [css]);

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-[rgb(var(--text-muted))]">
          Live preview (draft tokens)
        </span>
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
      <div className="flex justify-center overflow-hidden rounded-xl border border-[rgb(var(--border))] bg-white">
        <iframe
          ref={iframeRef}
          title="Global styles preview"
          className="border-0 bg-white"
          style={{ width: device === "mobile" ? 390 : "100%", height: 640 }}
        />
      </div>
    </div>
  );
}