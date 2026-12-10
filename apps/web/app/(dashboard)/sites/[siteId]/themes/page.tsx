"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { InstalledTheme, ThemeSummary } from "@/lib/types";
import { Badge, Button, Card, ConfirmDialog, Modal, Skeleton, Spinner, formatDate, useToast } from "@/components/ui";

interface ThemeDetail {
  slug: string;
  name: string;
  version: string;
  description: string;
  category: string;
  pages: { slug: string; title: string; layout?: string }[];
  preview?: { pages?: { slug: string; title: string; exists?: boolean }[]; warnings?: string[] };
  tokens?: Record<string, unknown>;
}

export default function ThemesPage() {
  const params = useParams<{ siteId: string }>();
  const siteId = params.siteId;
  const { push } = useToast();

  const [installed, setInstalled] = useState<InstalledTheme | null>(null);
  const [catalog, setCatalog] = useState<ThemeSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [detail, setDetail] = useState<ThemeDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [installTarget, setInstallTarget] = useState<ThemeDetail | null>(null);
  const [installing, setInstalling] = useState(false);

  const [resetSlot, setResetSlot] = useState<"header" | "footer" | null>(null);
  const [resetting, setResetting] = useState(false);
  const [publishingSlots, setPublishingSlots] = useState(false);

  const load = useCallback(() => {
    setError(null);
    api
      .get(`/sites/${siteId}/theme`)
      .then(setInstalled)
      .catch((err) => setError(err?.message ?? "Failed to load installed theme"));
    api
      .get("/themes")
      .then((json) => setCatalog(json.items ?? []))
      .catch((err) => setError(err?.message ?? "Failed to load theme catalog"));
  }, [siteId]);

  useEffect(load, [load]);

  async function openDetail(theme: ThemeSummary) {
    setDetailLoading(true);
    setDetail(null);
    try {
      const json = await api.get(`/themes/${theme.slug}`);
      setDetail(json);
      setInstallTarget(json);
    } catch (err: any) {
      push("error", err?.message ?? "Could not load theme details");
    } finally {
      setDetailLoading(false);
    }
  }

  async function install() {
    if (!installTarget) return;
    setInstalling(true);
    try {
      const result = await api.post(`/sites/${siteId}/theme/install/${installTarget.slug}`, { activate: true });
      const created: string[] = result.createdPages ?? [];
      const skipped: string[] = result.skippedPages ?? [];
      push(
        "success",
        created.length > 0
          ? `Theme installed — ${created.length} page(s) created${skipped.length ? `, ${skipped.length} kept` : ""}`
          : "Theme activated — all pages already existed and were kept",
      );
      setInstallTarget(null);
      load();
    } catch (err: any) {
      push("error", err?.message ?? "Install failed");
    } finally {
      setInstalling(false);
    }
  }

  async function resetSlots() {
    if (!resetSlot) return;
    setResetting(true);
    try {
      await api.post(`/sites/${siteId}/theme/reset-slots`, { slot: resetSlot });
      push("success", `${resetSlot === "header" ? "Header" : "Footer"} restored from the theme into the draft — publish to apply`);
      setResetSlot(null);
      load();
    } catch (err: any) {
      push("error", err?.message ?? "Reset failed");
    } finally {
      setResetting(false);
    }
  }

  async function publishSlots() {
    setPublishingSlots(true);
    try {
      await api.post(`/sites/${siteId}/theme/slots/publish`, {});
      push("success", "Header/footer changes published to the live site");
      load();
    } catch (err: any) {
      push("error", err?.message ?? "Publish failed");
    } finally {
      setPublishingSlots(false);
    }
  }

  const currentSlug = installed?.theme?.slug ?? installed?.binding?.themeSlug ?? null;
  const slotChanges = installed?.binding?.hasUnpublishedChanges;
  const unpublishedSlots = [slotChanges?.header ? "header" : null, slotChanges?.footer ? "footer" : null].filter(Boolean);

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight">Theme</h1>
        <p className="mt-1 text-sm text-[rgb(var(--text-muted))]">
          Installing a theme generates the pages your site is missing. Pages you already edited are never overwritten.
        </p>
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-400/40 bg-red-500/10 px-4 py-3 text-sm text-red-600 dark:text-red-400">{error}</div>
      )}

      {/* current theme */}
      <Card className="mb-8 p-5">
        {installed === null ? (
          <Skeleton className="h-16" />
        ) : installed.theme || installed.binding ? (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[rgb(var(--text-muted))]">Active theme</p>
              <p className="mt-1 text-lg font-semibold">
                {installed.theme?.name ?? currentSlug}{" "}
                {installed.theme?.version && <span className="text-sm font-normal text-[rgb(var(--text-muted))]">v{installed.theme.version}</span>}
              </p>
              {installed.binding?.activatedAt && (
                <p className="mt-0.5 text-xs text-[rgb(var(--text-muted))]">Activated {formatDate(installed.binding.activatedAt)}</p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {unpublishedSlots.length > 0 && (
                <>
                  <Badge tone="amber">Unpublished: {unpublishedSlots.join(" + ")}</Badge>
                  <Button variant="primary" loading={publishingSlots} onClick={publishSlots}>
                    Publish
                  </Button>
                </>
              )}
              <Link href={`/sites/${siteId}/builder/header`}>
                <Button>Edit header</Button>
              </Link>
              <Link href={`/sites/${siteId}/builder/footer`}>
                <Button>Edit footer</Button>
              </Link>
              <Button onClick={() => setResetSlot("header")}>Reset header</Button>
              <Button onClick={() => setResetSlot("footer")}>Reset footer</Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[rgb(var(--text-muted))]">Active theme</p>
              <p className="mt-1 text-lg font-semibold">None installed</p>
              <p className="mt-0.5 text-xs text-[rgb(var(--text-muted))]">Pick one below to generate your starter pages.</p>
            </div>
          </div>
        )}
      </Card>

      {/* catalog */}
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-[rgb(var(--text-muted))]">Theme library</h2>
      {catalog === null && !error && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, index) => (
            <Skeleton key={index} className="h-56" />
          ))}
        </div>
      )}
      {detailLoading && (
        <div className="mb-4 flex items-center gap-2 text-sm text-[rgb(var(--text-muted))]">
          <Spinner className="size-4" /> Loading theme…
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {(catalog ?? []).map((theme) => (
          <Card key={theme.slug} className="flex flex-col overflow-hidden">
            <div
              className="h-32"
              style={{
                background: theme.previewImage
                  ? `center/cover no-repeat url(${theme.previewImage})`
                  : "linear-gradient(135deg, oklch(0.55 0.15 255), oklch(0.35 0.1 220))",
              }}
              role="img"
              aria-label={`${theme.name} preview`}
            />
            <div className="flex flex-1 flex-col p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-medium">{theme.name}</h3>
                {currentSlug === theme.slug ? <Badge tone="green">Active</Badge> : <Badge tone="blue">{theme.category}</Badge>}
              </div>
              <p className="mt-1 line-clamp-2 flex-1 text-xs text-[rgb(var(--text-muted))]">{theme.description}</p>
              <p className="mt-2 text-[11px] text-[rgb(var(--text-muted))]">
                {theme.pageCount} pages · v{theme.version}
                {theme.minimumPlanSlug && theme.minimumPlanSlug !== "free" ? ` · plan: ${theme.minimumPlanSlug}` : ""}
              </p>
              <Button className="mt-3 w-full" variant={currentSlug === theme.slug ? "secondary" : "primary"} onClick={() => openDetail(theme)}>
                {currentSlug === theme.slug ? "View details" : "Preview & install"}
              </Button>
            </div>
          </Card>
        ))}
      </div>

      {/* install preview */}
      <Modal
        open={installTarget !== null}
        onClose={() => setInstallTarget(null)}
        title={installTarget ? `Install "${installTarget.name}"` : ""}
        wide
        footer={
          <>
            <Button onClick={() => setInstallTarget(null)}>Cancel</Button>
            <Button variant="primary" loading={installing} onClick={install}>
              Install & activate
            </Button>
          </>
        }
      >
        {installTarget && (
          <div className="space-y-4 text-sm">
            <p className="text-[rgb(var(--text-muted))]">{installTarget.description}</p>
            <div>
              <p className="mb-2 font-semibold">Pages this theme provides:</p>
              <ul className="grid gap-1.5 sm:grid-cols-2">
                {(installTarget.preview?.pages ?? installTarget.pages ?? []).map((page: any) => (
                  <li key={page.slug} className="flex items-center gap-2 rounded-lg border border-[rgb(var(--border))] px-3 py-1.5">
                    <span className="font-mono text-xs">{page.slug}</span>
                    <span className="truncate text-xs text-[rgb(var(--text-muted))]">{page.title}</span>
                    {page.exists === false && <Badge tone="green">will create</Badge>}
                    {page.exists === true && <Badge>exists — kept</Badge>}
                  </li>
                ))}
              </ul>
            </div>
            {installTarget.preview?.warnings && installTarget.preview.warnings.length > 0 && (
              <div className="rounded-lg border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-400">
                {installTarget.preview.warnings.map((warning, index) => (
                  <p key={index}>⚠ {warning}</p>
                ))}
              </div>
            )}
            <p className="text-xs text-[rgb(var(--text-muted))]">
              Existing pages you edited are skipped automatically. Design tokens and the header/footer trees are refreshed.
            </p>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={resetSlot !== null}
        onClose={() => setResetSlot(null)}
        onConfirm={resetSlots}
        busy={resetting}
        danger
        title="Reset slot"
        message={`This restores the theme's default ${resetSlot ?? ""} tree. Custom ${resetSlot ?? ""} blocks will be lost.`}
        confirmLabel="Reset"
      />
    </div>
  );
}