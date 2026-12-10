"use client";

import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Badge, Button, Card, ConfirmDialog, Input, Modal, Select, Skeleton, Textarea, Toggle, useToast } from "@/components/ui";
import { RevisionsDrawer } from "@/components/builder/revisions";
import { StylesPreview } from "@/components/styles-preview";

/* ------------------------------------------------------------ token model */

type TokenDraft = Record<string, any>;

interface TokenFieldConfig {
  group: string;
  key: string;
  label: string;
  kind: "color" | "text" | "number" | "select" | "boolean";
  options?: string[];
}

const COLOR_FIELDS: [string, string][] = [
  ["background", "Background"],
  ["foreground", "Body text"],
  ["muted", "Muted"],
  ["mutedForeground", "Muted text"],
  ["card", "Card"],
  ["cardForeground", "Card text"],
  ["primary", "Primary"],
  ["primaryForeground", "On primary"],
  ["secondary", "Secondary"],
  ["secondaryForeground", "On secondary"],
  ["accent", "Accent"],
  ["accentForeground", "On accent"],
  ["border", "Border"],
  ["input", "Input"],
  ["ring", "Focus ring"],
  ["success", "Success"],
  ["warning", "Warning"],
  ["destructive", "Destructive"],
  ["overlay", "Overlay"],
];

const SECTIONS: { title: string; fields: TokenFieldConfig[] }[] = [
  {
    title: "Colors",
    fields: COLOR_FIELDS.map(([key, label]) => ({ group: "colors", key, label, kind: "color" as const })),
  },
  {
    title: "Gradients",
    fields: [
      { group: "gradients", key: "hero", label: "Hero gradient", kind: "text" },
      { group: "gradients", key: "accent", label: "Accent gradient", kind: "text" },
      { group: "gradients", key: "mesh", label: "Mesh gradient", kind: "text" },
    ],
  },
  {
    title: "Typography",
    fields: [
      { group: "typography", key: "fontSans", label: "Body font", kind: "text" },
      { group: "typography", key: "fontDisplay", label: "Heading font", kind: "text" },
      { group: "typography", key: "fontMono", label: "Mono font", kind: "text" },
      { group: "typography", key: "baseSize", label: "Base size", kind: "text" },
      { group: "typography", key: "scaleRatio", label: "Scale ratio", kind: "number" },
      { group: "typography", key: "headingWeight", label: "Heading weight", kind: "number" },
      { group: "typography", key: "bodyWeight", label: "Body weight", kind: "number" },
      { group: "typography", key: "lineHeight", label: "Line height", kind: "number" },
      { group: "typography", key: "letterSpacing", label: "Letter spacing", kind: "text" },
    ],
  },
  {
    title: "Spacing & radius",
    fields: [
      { group: "spacing", key: "sectionY", label: "Section spacing", kind: "text" },
      { group: "spacing", key: "containerMax", label: "Container max width", kind: "text" },
      { group: "spacing", key: "containerNarrow", label: "Narrow container", kind: "text" },
      { group: "spacing", key: "gutter", label: "Grid gutter", kind: "text" },
      { group: "spacing", key: "radius", label: "Radius", kind: "text" },
      { group: "spacing", key: "radiusLarge", label: "Large radius", kind: "text" },
    ],
  },
  {
    title: "Effects",
    fields: [
      { group: "effects", key: "shadowSm", label: "Shadow sm", kind: "text" },
      { group: "effects", key: "shadowMd", label: "Shadow md", kind: "text" },
      { group: "effects", key: "shadowLg", label: "Shadow lg", kind: "text" },
      { group: "effects", key: "shadowGlow", label: "Shadow glow", kind: "text" },
      { group: "effects", key: "blur", label: "Blur", kind: "text" },
      { group: "effects", key: "transitionFast", label: "Transition fast", kind: "text" },
      { group: "effects", key: "transitionBase", label: "Transition base", kind: "text" },
    ],
  },
  {
    title: "Layout presets",
    fields: [
      { group: "layout", key: "headerStyle", label: "Header style", kind: "select", options: ["solid", "transparent", "glass", "bordered"] },
      { group: "layout", key: "footerStyle", label: "Footer style", kind: "select", options: ["muted", "surface", "dark", "gradient"] },
      { group: "layout", key: "cardStyle", label: "Card style", kind: "select", options: ["flat", "elevated", "bordered", "glass"] },
      { group: "layout", key: "cornerStyle", label: "Corners", kind: "select", options: ["sharp", "soft", "round", "pill"] },
      { group: "layout", key: "density", label: "Density", kind: "select", options: ["compact", "comfortable", "spacious"] },
    ],
  },
  {
    title: "Motion",
    fields: [
      { group: "motion", key: "enabled", label: "Animations enabled", kind: "boolean" },
      { group: "motion", key: "defaultPreset", label: "Default preset", kind: "text" },
      { group: "motion", key: "intensity", label: "Intensity", kind: "select", options: ["subtle", "balanced", "expressive"] },
    ],
  },
];

const KNOWN_GROUPS = ["colors", "gradients", "typography", "spacing", "effects", "motion", "layout"] as const;

/* ------------------------------------------------------------------ page */

export default function GlobalStylesPage() {
  const params = useParams<{ siteId: string }>();
  const siteId = params.siteId;
  const { push } = useToast();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<TokenDraft | null>(null);
  const [savedSnapshot, setSavedSnapshot] = useState("");
  const [themeDefaults, setThemeDefaults] = useState<TokenDraft | null>(null);
  const [draftVersion, setDraftVersion] = useState(0);
  const [publishedVersion, setPublishedVersion] = useState(0);
  const [hasUnpublishedChanges, setHasUnpublishedChanges] = useState(false);

  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [revisionsOpen, setRevisionsOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState("");
  const [importError, setImportError] = useState<string | null>(null);

  const dirty = draft !== null && JSON.stringify(draft) !== savedSnapshot;

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const styles = await api.get(`/sites/${siteId}/theme/styles`);
      const light = (styles?.tokens?.light ?? styles?.tokens) as TokenDraft | null;
      if (!light || typeof light !== "object") throw new Error("This site has no design tokens yet — install a theme first");
      setDraft(structuredClone(light));
      setSavedSnapshot(JSON.stringify(structuredClone(light)));
      setDraftVersion(styles?.draftVersion ?? 0);
      setPublishedVersion(styles?.publishedVersion ?? 0);
      setHasUnpublishedChanges(Boolean(styles?.hasUnpublishedChanges));

      const themeState = await api.get(`/sites/${siteId}/theme`).catch(() => null);
      const themeSlug = themeState?.theme?.slug ?? themeState?.binding?.themeSlug;
      if (themeSlug) {
        const detail = await api.get(`/themes/${themeSlug}`).catch(() => null);
        if (detail?.tokens) setThemeDefaults(detail.tokens as TokenDraft);
      }
    } catch (err: any) {
      setError(err?.message ?? "Failed to load global styles");
    } finally {
      setLoading(false);
    }
  }, [siteId]);

  useEffect(() => {
    load();
  }, [load]);

  const updateGroup = useCallback((group: string, key: string, value: unknown) => {
    setDraft((current) => {
      if (!current) return current;
      return { ...current, [group]: { ...((current[group] as object) ?? {}), [key]: value } };
    });
  }, []);

  const saveDraft = useCallback(
    async (silent = false): Promise<boolean> => {
      if (!draft) return false;
      setSaving(true);
      try {
        const tokens: Record<string, unknown> = {};
        for (const group of KNOWN_GROUPS) {
          if (draft[group] !== undefined) tokens[group] = draft[group];
        }
        const response = await api.put(`/sites/${siteId}/theme/styles`, { tokens, expectedVersion: draftVersion });
        const light = (response?.tokens?.light ?? response?.tokens) as TokenDraft;
        setDraft(structuredClone(light));
        setSavedSnapshot(JSON.stringify(structuredClone(light)));
        setDraftVersion(response?.draftVersion ?? draftVersion + 1);
        setHasUnpublishedChanges(Boolean(response?.hasUnpublishedChanges));
        if (!silent) push("success", "Draft saved");
        return true;
      } catch (err: any) {
        push("error", err?.message ?? "Save failed");
        return false;
      } finally {
        setSaving(false);
      }
    },
    [siteId, draft, draftVersion, push],
  );

  async function publishStyles() {
    setPublishing(true);
    try {
      if (dirty) {
        const saved = await saveDraft(true);
        if (!saved) return;
      }
      const response = await api.post(`/sites/${siteId}/theme/styles/publish`, {});
      setPublishedVersion(response?.publishedVersion ?? publishedVersion + 1);
      setHasUnpublishedChanges(false);
      push("success", "Global styles published to the live site");
    } catch (err: any) {
      push("error", err?.message ?? "Publish failed");
    } finally {
      setPublishing(false);
    }
  }

  function resetAll() {
    if (!themeDefaults) return;
    setResetOpen(false);
    setDraft(structuredClone(themeDefaults));
    push("info", "Theme defaults loaded into the draft — save and publish to apply");
  }

  function resetToken(group: string, key: string) {
    const fallback = themeDefaults?.[group]?.[key];
    if (fallback !== undefined) updateGroup(group, key, fallback);
  }

  function exportTokens() {
    if (!draft) return;
    const blob = new Blob([JSON.stringify(draft, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "design-tokens.json";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  function importTokens() {
    let parsed: unknown;
    try {
      parsed = JSON.parse(importText);
    } catch {
      setImportError("Invalid JSON");
      return;
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      setImportError("Expected a JSON object");
      return;
    }
    const taken: Record<string, unknown> = {};
    for (const group of KNOWN_GROUPS) {
      const value = (parsed as Record<string, unknown>)[group];
      if (value && typeof value === "object") taken[group] = value;
    }
    if (Object.keys(taken).length === 0) {
      setImportError("No recognized token groups (colors, gradients, typography, spacing, effects, motion, layout)");
      return;
    }
    setDraft((current) => (current ? { ...current, ...taken } : current));
    setImportOpen(false);
    setImportText("");
    setImportError(null);
    push("info", "Imported into the draft — review, then save and publish");
  }

  return (
    <div className="mx-auto max-w-7xl px-6 py-8">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Global styles</h1>
          <p className="mt-1 text-sm text-[rgb(var(--text-muted))]">
            Design tokens for this website. Drafts stay private — the live site only changes when you publish.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {dirty ? (
            <Badge tone="amber">Unsaved</Badge>
          ) : hasUnpublishedChanges ? (
            <Badge tone="amber">Unpublished changes</Badge>
          ) : (
            <Badge tone="green">Published</Badge>
          )}
          <Button onClick={() => setRevisionsOpen(true)}>History</Button>
          <Button onClick={() => setImportOpen(true)}>Import</Button>
          <Button onClick={exportTokens} disabled={!draft}>
            Export
          </Button>
          <Button onClick={() => setResetOpen(true)} disabled={!themeDefaults || !draft}>
            Reset
          </Button>
          <Button loading={saving} disabled={!dirty} onClick={() => saveDraft()}>
            Save draft
          </Button>
          <Button variant="primary" loading={publishing} disabled={!hasUnpublishedChanges && !dirty} onClick={publishStyles}>
            Publish
          </Button>
        </div>
      </div>

      <p className="mb-4 text-xs text-[rgb(var(--text-muted))]">
        Draft v{draftVersion} · published v{publishedVersion}
      </p>

      {error && (
        <div className="mb-4 rounded-lg border border-red-400/40 bg-red-500/10 px-4 py-3 text-sm text-red-600 dark:text-red-400">
          {error}
        </div>
      )}

      {loading && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Skeleton className="h-96" />
          <Skeleton className="h-96" />
        </div>
      )}

      {!loading && !error && draft && (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(380px,1fr)_minmax(420px,3fr)]">
          <div className="space-y-3">
            {SECTIONS.map((section) => (
              <Card key={section.title} className="overflow-hidden">
                <details open={section.title === "Colors"}>
                  <summary className="cursor-pointer select-none px-4 py-3 text-sm font-semibold">{section.title}</summary>
                  <div className={`grid gap-3 px-4 pb-4 ${section.title === "Colors" ? "sm:grid-cols-2" : ""}`}>
                    {section.fields.map((field) => (
                      <TokenFieldRow
                        key={`${field.group}.${field.key}`}
                        field={field}
                        value={draft[field.group]?.[field.key]}
                        hasDefault={themeDefaults?.[field.group]?.[field.key] !== undefined}
                        onChange={(value) => updateGroup(field.group, field.key, value)}
                        onReset={() => resetToken(field.group, field.key)}
                      />
                    ))}
                  </div>
                </details>
              </Card>
            ))}
          </div>

          <div className="lg:sticky lg:top-20">
            <StylesPreview tokens={draft} />
          </div>
        </div>
      )}

      <ConfirmDialog
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        onConfirm={resetAll}
        title="Reset all tokens"
        message="The draft will be replaced with the active theme's default tokens. Nothing changes on the live site until you save and publish."
        confirmLabel="Load theme defaults"
      />

      <Modal
        open={importOpen}
        onClose={() => {
          setImportOpen(false);
          setImportError(null);
        }}
        title="Import design tokens"
        footer={
          <>
            <Button
              onClick={() => {
                setImportOpen(false);
                setImportError(null);
              }}
            >
              Cancel
            </Button>
            <Button variant="primary" disabled={!importText.trim()} onClick={importTokens}>
              Import into draft
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-sm text-[rgb(var(--text-muted))]">
            Paste a token JSON object (the same format as Export). Known groups replace their draft counterparts; the result stays a
            draft until you save and publish.
          </p>
          <Textarea value={importText} onChange={(e) => setImportText(e.target.value)} rows={10} className="font-mono !text-xs" placeholder='{" colors": { "primary": "#2563eb" } }' />
          {importError && <p className="text-xs text-red-500">{importError}</p>}
        </div>
      </Modal>

      <RevisionsDrawer
        open={revisionsOpen}
        onClose={() => setRevisionsOpen(false)}
        basePath={`/sites/${siteId}/documents/styles`}
        onRestored={load}
      />
    </div>
  );
}

/* ----------------------------------------------------------- field rows */

function TokenFieldRow({
  field,
  value,
  hasDefault,
  onChange,
  onReset,
}: {
  field: TokenFieldConfig;
  value: unknown;
  hasDefault: boolean;
  onChange: (value: unknown) => void;
  onReset: () => void;
}) {
  const stringValue = value === undefined || value === null ? "" : String(value);

  return (
    <div className="min-w-0">
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="truncate text-[11px] font-medium text-[rgb(var(--text-muted))]" title={field.label}>
          {field.label}
        </span>
        {hasDefault && (
          <button
            onClick={onReset}
            className="shrink-0 rounded px-1 text-[10px] text-[rgb(var(--text-muted))] hover:bg-[rgb(var(--surface-3))] hover:text-[rgb(var(--text))]"
            title={`Reset to theme default (${themeDefaultLabel(value)})`}
            aria-label={`Reset ${field.label}`}
          >
            ↺
          </button>
        )}
      </div>

      {field.kind === "boolean" ? (
        <Toggle checked={Boolean(value)} onChange={onChange} label={field.label} />
      ) : field.kind === "select" ? (
        <Select value={stringValue} onChange={(e) => onChange(e.target.value)} className="!py-1.5 !text-xs">
          <option value="">—</option>
          {(field.options ?? []).map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </Select>
      ) : field.kind === "color" ? (
        <div className="flex items-center gap-1.5">
          <input
            type="color"
            value={/^#[0-9a-f]{6}$/i.test(stringValue) ? stringValue : "#000000"}
            onChange={(e) => onChange(e.target.value)}
            className="h-7 w-9 shrink-0 cursor-pointer rounded border border-[rgb(var(--border))] bg-transparent"
            aria-label={`${field.label} color picker`}
          />
          <Input value={stringValue} onChange={(e) => onChange(e.target.value)} className="!py-1.5 font-mono !text-[11px]" placeholder="#2563eb or oklch(…)" />
        </div>
      ) : field.kind === "number" ? (
        <Input
          type="number"
          value={stringValue}
          onChange={(e) => {
            if (e.target.value === "") return;
            const parsed = Number(e.target.value);
            if (!Number.isNaN(parsed)) onChange(parsed);
          }}
          className="!py-1.5 !text-xs"
        />
      ) : (
        <Input value={stringValue} onChange={(e) => onChange(e.target.value)} className="!py-1.5 !text-xs" />
      )}
    </div>
  );
}

function themeDefaultLabel(value: unknown): string {
  const text = value === undefined || value === null ? "" : String(value);
  return text.length > 40 ? text.slice(0, 40) + "…" : text || "default";
}