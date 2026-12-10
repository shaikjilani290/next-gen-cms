"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";
import type { Site } from "@/lib/types";
import { Badge, Card, EmptyState, Skeleton, formatDate } from "@/components/ui";

export default function OverviewPage() {
  const { user, activeOrganization } = useSession();
  const [sites, setSites] = useState<Site[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!activeOrganization) {
      setSites([]);
      return;
    }
    let cancelled = false;
    api
      .get(`/organizations/${activeOrganization.id}/sites`)
      .then((json) => {
        if (!cancelled) setSites(json.items ?? []);
      })
      .catch((err) => {
        if (!cancelled) setError(err?.message ?? "Failed to load websites");
      });
    return () => {
      cancelled = true;
    };
  }, [activeOrganization]);

  const live = (sites ?? []).filter((site) => site.status === "live").length;
  const published = (sites ?? []).filter((site) => site.published).length;

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <div className="mb-8">
        <h1 className="text-2xl font-semibold tracking-tight">
          {user?.name ? `Welcome back, ${user.name.split(" ")[0]}` : "Welcome back"}
        </h1>
        <p className="mt-1 text-sm text-[rgb(var(--text-muted))]">
          {activeOrganization ? `${activeOrganization.name} workspace` : "No organization selected"}
        </p>
      </div>

      <div className="mb-8 grid gap-4 sm:grid-cols-3">
        <Card className="p-5">
          <p className="text-sm text-[rgb(var(--text-muted))]">Websites</p>
          {sites === null ? <Skeleton className="mt-2 h-8 w-16" /> : <p className="mt-1 text-3xl font-semibold tracking-tight">{sites.length}</p>}
        </Card>
        <Card className="p-5">
          <p className="text-sm text-[rgb(var(--text-muted))]">Live sites</p>
          {sites === null ? <Skeleton className="mt-2 h-8 w-16" /> : <p className="mt-1 text-3xl font-semibold tracking-tight">{live}</p>}
        </Card>
        <Card className="p-5">
          <p className="text-sm text-[rgb(var(--text-muted))]">With published pages</p>
          {sites === null ? <Skeleton className="mt-2 h-8 w-16" /> : <p className="mt-1 text-3xl font-semibold tracking-tight">{published}</p>}
        </Card>
      </div>

      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-[rgb(var(--text-muted))]">Recent websites</h2>
        <Link href="/sites/new" className="text-sm font-medium text-brand-600 hover:underline dark:text-brand-300">
          + New website
        </Link>
      </div>

      {error && (
        <div className="rounded-lg border border-red-400/40 bg-red-500/10 px-4 py-3 text-sm text-red-600 dark:text-red-400">{error}</div>
      )}

      {sites === null && !error && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
      )}

      {sites !== null && sites.length === 0 && !error && (
        <EmptyState
          title="No websites yet"
          message="Create your first website: pick a name, choose a theme, and the builder opens automatically."
          action={
            <Link href="/sites/new" className="inline-flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">
              Create website
            </Link>
          }
        />
      )}

      {sites !== null && sites.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2">
          {sites.slice(0, 6).map((site) => (
            <Link key={site.id} href={`/sites/${site.id}/pages`} className="group">
              <Card className="p-5 transition-shadow group-hover:shadow-md">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="truncate font-medium">{site.name}</h3>
                    <p className="mt-0.5 truncate text-sm text-[rgb(var(--text-muted))]">/{site.slug}</p>
                  </div>
                  {site.status === "live" ? <Badge tone="green">Live</Badge> : <Badge>{site.status}</Badge>}
                </div>
                <p className="mt-3 text-xs text-[rgb(var(--text-muted))]">
                  {site.published ? `Last published ${formatDate(site.lastPublishedAt)}` : "Nothing published yet"}
                </p>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}