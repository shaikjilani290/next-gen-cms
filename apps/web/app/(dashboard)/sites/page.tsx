"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";
import type { Site } from "@/lib/types";
import { Badge, Button, Card, EmptyState, Input, Skeleton, formatDate } from "@/components/ui";

export default function SitesPage() {
  const { activeOrganization } = useSession();
  const [sites, setSites] = useState<Site[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  const load = useCallback(() => {
    if (!activeOrganization) {
      setSites([]);
      return;
    }
    setSites(null);
    api
      .get(`/organizations/${activeOrganization.id}/sites`)
      .then((json) => setSites(json.items ?? []))
      .catch((err) => setError(err?.message ?? "Failed to load websites"));
  }, [activeOrganization]);

  useEffect(load, [load]);

  const filtered = (sites ?? []).filter(
    (site) => site.name.toLowerCase().includes(search.toLowerCase()) || site.slug.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Websites</h1>
          <p className="mt-1 text-sm text-[rgb(var(--text-muted))]">Every site in {activeOrganization?.name ?? "your organization"}.</p>
        </div>
        <Link href="/sites/new">
          <Button variant="primary">+ New website</Button>
        </Link>
      </div>

      {sites !== null && sites.length > 3 && (
        <div className="mb-4 max-w-xs">
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Filter websites…" aria-label="Filter websites" />
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-red-400/40 bg-red-500/10 px-4 py-3 text-sm text-red-600 dark:text-red-400">{error}</div>
      )}

      {sites === null && !error && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, index) => (
            <Skeleton key={index} className="h-40" />
          ))}
        </div>
      )}

      {sites !== null && filtered.length === 0 && !error && (
        <EmptyState
          title={search ? "No websites match that filter" : "No websites yet"}
          message={search ? undefined : "Create your first website and open the visual builder."}
          action={
            !search ? (
              <Link href="/sites/new">
                <Button variant="primary">Create website</Button>
              </Link>
            ) : undefined
          }
        />
      )}

      {filtered.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((site) => (
            <Card key={site.id} className="flex flex-col p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <Link href={`/sites/${site.id}/pages`} className="block truncate font-medium hover:underline">
                    {site.name}
                  </Link>
                  <p className="mt-0.5 truncate text-sm text-[rgb(var(--text-muted))]">/{site.slug}</p>
                </div>
                {site.status === "live" ? <Badge tone="green">Live</Badge> : <Badge>{site.status}</Badge>}
              </div>

              {site.description && <p className="mt-3 line-clamp-2 text-sm text-[rgb(var(--text-muted))]">{site.description}</p>}

              <div className="mt-auto pt-4">
                <p className="text-xs text-[rgb(var(--text-muted))]">
                  {site.published ? `Published ${formatDate(site.lastPublishedAt)}` : "Draft — nothing published"}
                  {site.theme ? ` · theme: ${site.theme}` : ""}
                </p>
                <div className="mt-3 flex gap-2">
                  <Link href={`/sites/${site.id}/pages`} className="flex-1">
                    <Button className="w-full">Pages</Button>
                  </Link>
                  <Link href={`/sites/${site.id}`} className="flex-1">
                    <Button className="w-full">Settings</Button>
                  </Link>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}