"use client";

import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { Site, SiteDomain } from "@/lib/types";
import { Badge, Button, Card, ConfirmDialog, Field, Input, Skeleton, Textarea, formatDateTime, useToast } from "@/components/ui";

export default function SiteSettingsPage() {
  const params = useParams<{ siteId: string }>();
  const siteId = params.siteId;
  const router = useRouter();
  const { push } = useToast();

  const [site, setSite] = useState<Site | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);

  const [domains, setDomains] = useState<SiteDomain[] | null>(null);
  const [newDomain, setNewDomain] = useState("");
  const [domainBusy, setDomainBusy] = useState(false);
  const [removingDomain, setRemovingDomain] = useState<SiteDomain | null>(null);

  const [archiving, setArchiving] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);

  const load = useCallback(() => {
    setError(null);
    api
      .get(`/sites/${siteId}`)
      .then((json) => {
        const site = (json.site ?? json) as Site;
        setSite(site);
        setName(site.name ?? "");
        setCategory(site.category ?? "");
        setDescription(site.description ?? "");
      })
      .catch((err) => setError(err?.message ?? "Failed to load website"));
    api
      .get(`/sites/${siteId}/domains`)
      .then((json) => setDomains(json.items ?? []))
      .catch(() => setDomains([]));
  }, [siteId]);

  useEffect(load, [load]);

  async function save() {
    setSaving(true);
    try {
      await api.patch(`/sites/${siteId}`, {
        name: name.trim(),
        category: category.trim() || null,
        description: description.trim() || null,
      });
      push("success", "Settings saved");
      load();
    } catch (err: any) {
      push("error", err?.message ?? "Save failed");
    } finally {
      setSaving(false);
    }
  }

  async function addDomain() {
    setDomainBusy(true);
    try {
      await api.post(`/sites/${siteId}/domains`, { hostname: newDomain.trim() });
      push("success", "Domain added — verify ownership in your DNS");
      setNewDomain("");
      load();
    } catch (err: any) {
      push("error", err?.message ?? "Could not add domain");
    } finally {
      setDomainBusy(false);
    }
  }

  async function removeDomain() {
    if (!removingDomain) return;
    setDomainBusy(true);
    try {
      await api.del(`/sites/${siteId}/domains/${removingDomain.id}`);
      push("success", "Domain removed");
      setRemovingDomain(null);
      load();
    } catch (err: any) {
      push("error", err?.message ?? "Remove failed");
    } finally {
      setDomainBusy(false);
    }
  }

  async function archiveSite() {
    setArchiving(true);
    try {
      await api.del(`/sites/${siteId}`);
      push("success", "Website archived");
      router.push("/sites");
    } catch (err: any) {
      push("error", err?.message ?? "Archive failed");
      setArchiving(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl px-6 py-8">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight">Website settings</h1>
        <p className="mt-1 text-sm text-[rgb(var(--text-muted))]">{site ? `/${site.slug}` : "Loading…"}</p>
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-400/40 bg-red-500/10 px-4 py-3 text-sm text-red-600 dark:text-red-400">{error}</div>
      )}

      {site === null && !error && <Skeleton className="h-64" />}

      {site && (
        <div className="space-y-6">
          <Card className="p-5">
            <h2 className="mb-4 font-semibold">General</h2>
            <div className="space-y-4">
              <Field label="Name">
                <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={160} />
              </Field>
              <Field label="Category">
                <Input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="business" maxLength={80} />
              </Field>
              <Field label="Description">
                <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} maxLength={1000} />
              </Field>
              <div className="flex items-center justify-between">
                <p className="text-xs text-[rgb(var(--text-muted))]">
                  Status: <Badge tone={site.status === "live" ? "green" : "neutral"}>{site.status}</Badge>
                  {site.lastPublishedAt ? ` · last published ${formatDateTime(site.lastPublishedAt)}` : ""}
                </p>
                <Button variant="primary" loading={saving} onClick={save} disabled={name.trim().length < 2}>
                  Save changes
                </Button>
              </div>
            </div>
          </Card>

          <Card className="p-5">
            <h2 className="mb-1 font-semibold">Domains</h2>
            <p className="mb-4 text-sm text-[rgb(var(--text-muted))]">
              Point a DNS record (CNAME or A) at this platform, then add the hostname here. Ownership must be verified before the domain serves traffic.
            </p>
            <div className="space-y-2">
              {(domains ?? []).map((domain) => (
                <div key={domain.id} className="flex items-center justify-between gap-3 rounded-lg border border-[rgb(var(--border))] px-3 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{domain.hostname}</p>
                    <p className="text-xs text-[rgb(var(--text-muted))]">
                      {domain.isPrimary ? "Primary · " : ""}
                      SSL {domain.sslConfigured ? "configured" : "not configured"}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Badge tone={domain.status === "verified" ? "green" : domain.status === "failed" ? "red" : "amber"}>{domain.status}</Badge>
                    <Button className="!px-2 !py-1 text-xs !text-red-600 dark:!text-red-400" onClick={() => setRemovingDomain(domain)}>
                      Remove
                    </Button>
                  </div>
                </div>
              ))}
              {domains !== null && domains.length === 0 && <p className="text-sm text-[rgb(var(--text-muted))]">No custom domains yet.</p>}
            </div>
            <div className="mt-4 flex gap-2">
              <Input value={newDomain} onChange={(e) => setNewDomain(e.target.value)} placeholder="www.example.com" className="!w-72" aria-label="New domain" />
              <Button loading={domainBusy} disabled={!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(newDomain.trim())} onClick={addDomain}>
                Add domain
              </Button>
            </div>
          </Card>

          <Card className="border-red-400/30 p-5">
            <h2 className="mb-1 font-semibold text-red-600 dark:text-red-400">Danger zone</h2>
            <p className="mb-4 text-sm text-[rgb(var(--text-muted))]">
              Archiving removes the site from listings and stops public access. Pages and media are retained for recovery.
            </p>
            <Button variant="danger" onClick={() => setArchiveOpen(true)} disabled={archiving}>
              Archive website
            </Button>
          </Card>
        </div>
      )}

      <ConfirmDialog
        open={removingDomain !== null}
        onClose={() => setRemovingDomain(null)}
        onConfirm={removeDomain}
        busy={domainBusy}
        danger
        title="Remove domain"
        message={`"${removingDomain?.hostname}" will no longer resolve to this website.`}
        confirmLabel="Remove"
      />

      <ConfirmDialog
        open={archiveOpen}
        onClose={() => setArchiveOpen(false)}
        onConfirm={archiveSite}
        busy={archiving}
        danger
        title="Archive website"
        message={site ? `"${site.name}" will be archived and taken offline.` : ""}
        confirmLabel="Archive"
      />
    </div>
  );
}