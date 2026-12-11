"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { api, ApiError } from "@/lib/api";
import { RevisionsDrawer } from "@/components/builder/revisions";
import { MediaPicker } from "@/components/media-picker";
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Field,
  Input,
  Modal,
  Select,
  Skeleton,
  Textarea,
  Toggle,
  formatDateTime,
  useToast,
} from "@/components/ui";
import type {
  CollectionDetail,
  CollectionEntryDetail,
  CollectionEntryRow,
  CollectionFieldDef,
  CollectionSettings,
  CollectionSummary,
} from "@/lib/types";

type Tab = "entries" | "schema" | "settings";

const FIELD_TYPE_LABELS: Record<string, string> = {
  text: "Text",
  textarea: "Textarea",
  number: "Number",
  boolean: "Boolean",
  date: "Date",
  select: "Dropdown",
  image: "Image",
  url: "URL",
  reference: "Reference",
};

const LIST_LAYOUTS = ["cards", "list", "masonry", "rows"];
const LIST_ORDERS = ["published-desc", "published-asc", "title-asc", "manual"];
const FIELD_KEY_PATTERN = /^[a-z][a-z0-9_]{1,63}$/;

function entryTitle(fields: CollectionFieldDef[], settings: CollectionSettings, data: Record<string, unknown>, slug: string): string {
  const pick = (key?: string): string => {
    if (!key) return "";
    const value = data?.[key];
    return typeof value === "string" || typeof value === "number" ? String(value) : "";
  };
  return (
    pick(settings.titleField) ||
    pick("title") ||
    pick(fields.find((field) => field.type === "text" || field.type === "textarea")?.fieldKey) ||
    slug
  );
}

function EntryStatusBadge({ entry }: { entry: CollectionEntryRow }) {
  if (entry.status === "archived") return <Badge tone="red">Archived</Badge>;
  if (entry.status === "published") {
    return entry.hasUnpublishedChanges ? <Badge tone="amber">Draft changes</Badge> : <Badge tone="green">Published</Badge>;
  }
  return <Badge tone="neutral">Draft</Badge>;
}

/* ------------------------------------------------------------ entry modal */

interface EntryModalProps {
  open: boolean;
  onClose: () => void;
  collection: CollectionDetail;
  siteId: string;
  entry: CollectionEntryDetail | null; // null = creating
  onSaved: () => void;
}

function EntryEditorModal({ open, onClose, collection, siteId, entry, onSaved }: EntryModalProps) {
  const { push } = useToast();
  const [formData, setFormData] = useState<Record<string, unknown>>({});
  const [slugValue, setSlugValue] = useState("");
  const [sortOrder, setSortOrder] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState<"draft" | "publish" | null>(null);
  const [pickerField, setPickerField] = useState<string | null>(null);
  const [refOptions, setRefOptions] = useState<Record<string, CollectionEntryRow[]>>({});
  const [refCollections, setRefCollections] = useState<Record<string, CollectionDetail>>({});

  const isPublished = entry?.status === "published";

  useEffect(() => {
    if (!open) return;
    setFormData(entry ? { ...(entry.data ?? {}) } : {});
    setSlugValue(entry?.slug ?? "");
    setSortOrder(entry?.sortOrder ?? 0);
    setErrors({});
    setFormError(null);
    // Reference pickers: preload target collections' entries + details.
    const targets = [...new Set(collection.fields.filter((field) => field.type === "reference" && field.referenceCollectionId).map((field) => field.referenceCollectionId as string))];
    if (targets.length > 0) {
      Promise.all(
        targets.map(async (targetId) => {
          const [detail, list] = await Promise.all([
            api.get(`/sites/${siteId}/collections/${targetId}`).catch(() => null),
            api.get(`/sites/${siteId}/collections/${targetId}/entries?pageSize=100`).catch(() => null),
          ]);
          return { targetId, detail: detail as CollectionDetail | null, rows: ((list as { items?: CollectionEntryRow[] })?.items ?? []) as CollectionEntryRow[] };
        }),
      )
        .then((results) => {
          const options: Record<string, CollectionEntryRow[]> = {};
          const collections: Record<string, CollectionDetail> = {};
          for (const result of results) {
            options[result.targetId] = result.rows;
            if (result.detail) collections[result.targetId] = result.detail;
          }
          setRefOptions(options);
          setRefCollections(collections);
        })
        .catch(() => undefined);
    } else {
      setRefOptions({});
      setRefCollections({});
    }
  }, [open, entry, collection, siteId]);

  function setField(key: string, value: unknown) {
    setFormData((current) => ({ ...current, [key]: value }));
    setErrors((current) => {
      if (!(key in current)) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  }

  async function save(mode: "draft" | "publish") {
    setSaving(mode);
    setFormError(null);
    const payloadErrors: Record<string, string> = {};
    for (const field of collection.fields) {
      if (field.required) {
        const value = formData[field.fieldKey];
        const empty = value === undefined || value === null || (typeof value === "string" && value.trim() === "") || (field.type === "boolean" && value !== true);
        if (empty) payloadErrors[field.fieldKey] = `${field.label} is required`;
      }
    }
    if (Object.keys(payloadErrors).length > 0) {
      setErrors(payloadErrors);
      setFormError("Please fix the highlighted fields.");
      setSaving(null);
      return;
    }
    try {
      let current = entry;
      if (current) {
        current = (await api.patch(`/sites/${siteId}/collections/${collection.id}/entries/${current.id}`, {
          data: formData,
          sortOrder,
          ...(isPublished ? {} : { slug: slugValue.trim() || undefined }),
          expectedVersion: current.version,
        })) as CollectionEntryDetail;
      } else {
        current = (await api.post(`/sites/${siteId}/collections/${collection.id}/entries`, {
          data: formData,
          sortOrder,
          slug: slugValue.trim() || undefined,
        })) as CollectionEntryDetail;
      }
      if (mode === "publish") {
        current = (await api.post(`/sites/${siteId}/collections/${collection.id}/entries/${current.id}/publish`, {
          expectedVersion: current.version,
        })) as CollectionEntryDetail;
        push("success", "Entry published");
      } else {
        push("success", "Draft saved");
      }
      onSaved();
      onClose();
    } catch (err: any) {
      if (err instanceof ApiError && err.status === 400 && err.code === "ENTRY_VALIDATION_FAILED") {
        const list = (err.details as { errors?: { key: string; message: string }[] } | undefined)?.errors ?? [];
        const mapped: Record<string, string> = {};
        for (const item of list) mapped[item.key] = item.message;
        setErrors(mapped);
        setFormError("The server rejected some values — see the fields below.");
      } else if (err instanceof ApiError && err.status === 409) {
        push("error", "This entry changed elsewhere — reopening the latest draft.");
        onSaved();
        onClose();
      } else if (err instanceof ApiError && err.status === 403) {
        push("error", "You don't have permission to publish entries.");
      } else {
        push("error", err?.message ?? "Save failed");
      }
    } finally {
      setSaving(null);
    }
  }

  function renderControl(field: CollectionFieldDef) {
    const value = formData[field.fieldKey];
    const error = errors[field.fieldKey];
    const errorNode = error ? <p className="mt-1 text-[10px] text-red-600 dark:text-red-400">{error}</p> : null;

    switch (field.type) {
      case "textarea":
        return (
          <>
            <Textarea value={typeof value === "string" ? value : ""} rows={4} onChange={(e) => setField(field.fieldKey, e.target.value)} aria-label={field.label} />
            {errorNode}
          </>
        );
      case "number":
        return (
          <>
            <Input
              type="number"
              value={value === undefined || value === null || value === "" ? "" : String(value)}
              onChange={(e) => setField(field.fieldKey, e.target.value === "" ? "" : Number(e.target.value))}
              aria-label={field.label}
            />
            {errorNode}
          </>
        );
      case "boolean":
        return (
          <div className="flex items-center gap-2 pt-1">
            <Toggle checked={value === true} onChange={(next) => setField(field.fieldKey, next)} label={field.label} />
            <span className="text-xs text-[rgb(var(--text-muted))]">{value === true ? "Yes" : "No"}</span>
            {errorNode}
          </div>
        );
      case "date":
        return (
          <>
            <Input type="date" value={typeof value === "string" ? value.slice(0, 10) : ""} onChange={(e) => setField(field.fieldKey, e.target.value)} aria-label={field.label} />
            {errorNode}
          </>
        );
      case "select":
        return (
          <>
            <Select value={typeof value === "string" ? value : ""} onChange={(e) => setField(field.fieldKey, e.target.value)} aria-label={field.label}>
              <option value="">—</option>
              {(field.options ?? []).map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
            {errorNode}
          </>
        );
      case "image":
        return (
          <>
            <div className="flex items-center gap-1.5">
              <Input
                value={typeof value === "string" ? value : ""}
                onChange={(e) => setField(field.fieldKey, e.target.value)}
                placeholder="Media id or https:// URL"
                className="flex-1 font-mono !text-xs"
                aria-label={field.label}
              />
              <Button className="!px-2 !py-1.5 text-[10px]" onClick={() => setPickerField(field.fieldKey)}>
                Pick media
              </Button>
            </div>
            {errorNode}
          </>
        );
      case "reference": {
        const targetId = field.referenceCollectionId;
        const target = targetId ? refCollections[targetId] : undefined;
        const rows = targetId ? (refOptions[targetId] ?? []) : [];
        return (
          <>
            <Select value={typeof value === "string" ? value : ""} onChange={(e) => setField(field.fieldKey, e.target.value)} aria-label={field.label}>
              <option value="">—</option>
              {rows.map((row) => (
                <option key={row.id} value={row.id}>
                  {entryTitle(target?.fields ?? [], target?.settings ?? {}, row.data ?? {}, row.slug)}
                  {row.status === "published" ? "" : ` (${row.status})`}
                </option>
              ))}
            </Select>
            <p className="mt-1 text-[10px] text-[rgb(var(--text-muted))]">
              Only <span className="font-medium">published</span> targets render as links publicly — draft targets show as plain text.
            </p>
            {errorNode}
          </>
        );
      }
      case "url":
        return (
          <>
            <Input type="url" value={typeof value === "string" ? value : ""} onChange={(e) => setField(field.fieldKey, e.target.value)} placeholder="https://…" aria-label={field.label} />
            {errorNode}
          </>
        );
      default:
        return (
          <>
            <Input value={typeof value === "string" || typeof value === "number" ? String(value) : ""} onChange={(e) => setField(field.fieldKey, e.target.value)} aria-label={field.label} />
            {errorNode}
          </>
        );
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={entry ? `Edit entry — ${entry.slug}` : `New entry — ${collection.name}`}
      wide
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button loading={saving === "draft"} disabled={saving !== null} onClick={() => save("draft")}>
            Save draft
          </Button>
          {!isPublished && (
            <Button variant="primary" loading={saving === "publish"} disabled={saving !== null} onClick={() => save("publish")}>
              {entry ? "Save & publish" : "Create & publish"}
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-3">
        {formError && (
          <div className="rounded-lg border border-red-400/40 bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-400" role="alert">
            {formError}
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="URL slug" hint={isPublished ? "Locked once published — public URLs must stay stable." : "Leave empty to auto-generate from the slug source / title field."}>
            <Input
              value={slugValue}
              disabled={isPublished}
              onChange={(e) => setSlugValue(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-"))}
              maxLength={191}
              placeholder="my-first-post"
              className="font-mono !text-xs"
            />
          </Field>
          <Field label="Sort order" hint="Used by the collection-list block when orderBy = manual.">
            <Input type="number" value={String(sortOrder)} onChange={(e) => setSortOrder(Number(e.target.value) || 0)} className="!text-xs" />
          </Field>
        </div>

        {collection.fields.map((field) => (
            <div key={field.fieldKey}>
              <span className="mb-1 block text-xs font-medium">
                {field.label}
                {field.required ? <span className="ml-1 text-red-500">*</span> : null}
                <span className="ml-2 font-mono text-[10px] font-normal text-[rgb(var(--text-muted))]">{field.fieldKey} · {FIELD_TYPE_LABELS[field.type] ?? field.type}</span>
              </span>
              {renderControl(field)}
            </div>
          ))}

        {collection.fields.length === 0 && (
          <p className="rounded-lg border border-dashed border-[rgb(var(--border))] px-3 py-6 text-center text-xs text-[rgb(var(--text-muted))]">
            This collection has no fields yet — add them in the Schema tab first.
          </p>
        )}

        <MediaPicker
          siteId={siteId}
          open={pickerField !== null}
          onClose={() => setPickerField(null)}
          onSelect={(file) => {
            if (pickerField) setField(pickerField, file.id);
            setPickerField(null);
          }}
        />
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------- main page */

export default function CollectionEditorPage() {
  const params = useParams<{ siteId: string; collectionId: string }>();
  const siteId = params.siteId;
  const collectionId = params.collectionId;
  const router = useRouter();
  const { push } = useToast();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [collection, setCollection] = useState<CollectionDetail | null>(null);
  const [siteSlug, setSiteSlug] = useState("");
  const [tab, setTab] = useState<Tab>("entries");

  // entries
  const [entries, setEntries] = useState<CollectionEntryRow[] | null>(null);
  const [entriesMeta, setEntriesMeta] = useState<{ page: number; pageSize: number; total: number; totalPages: number } | null>(null);
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [entryModal, setEntryModal] = useState<{ open: boolean; entry: CollectionEntryDetail | null }>({ open: false, entry: null });
  const [busyEntryId, setBusyEntryId] = useState<string | null>(null);
  const [deletingEntry, setDeletingEntry] = useState<CollectionEntryRow | null>(null);
  const [deleteEntryBusy, setDeleteEntryBusy] = useState(false);
  const [revisionsFor, setRevisionsFor] = useState<string | null>(null);

  // schema (local editable copy)
  const [schemaFields, setSchemaFields] = useState<CollectionFieldDef[]>([]);
  const [schemaDirty, setSchemaDirty] = useState(false);
  const [schemaSaving, setSchemaSaving] = useState(false);
  const [expandedField, setExpandedField] = useState<number | null>(null);
  const [siteCollections, setSiteCollections] = useState<CollectionSummary[]>([]);

  // settings
  const [detailsName, setDetailsName] = useState("");
  const [detailsDescription, setDetailsDescription] = useState("");
  const [detailsRoutes, setDetailsRoutes] = useState(false);
  const [detailsSaving, setDetailsSaving] = useState(false);
  const [settingsObj, setSettingsObj] = useState<CollectionSettings>({});
  const [settingsSaving, setSettingsSaving] = useState(false);

  const loadCollection = useCallback(() => {
    setLoadError(null);
    api
      .get(`/sites/${siteId}/collections/${collectionId}`)
      .then((json: CollectionDetail) => {
        setCollection(json);
        setSchemaFields(json.fields ?? []);
        setSchemaDirty(false);
        setDetailsName(json.name);
        setDetailsDescription(json.description ?? "");
        setDetailsRoutes(json.hasRoutes);
        setSettingsObj(json.settings ?? {});
      })
      .catch((err) => setLoadError(err?.message ?? "Failed to load collection"));
  }, [siteId, collectionId]);

  useEffect(() => {
    setLoading(true);
    loadCollection();
    api
      .get(`/sites/${siteId}`)
      .then((json) => setSiteSlug(json.site?.slug ?? ""))
      .catch(() => undefined);
    api
      .get(`/sites/${siteId}/collections?pageSize=100`)
      .then((json) => setSiteCollections(json.items ?? []))
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadCollection]);

  const loadEntries = useCallback(() => {
    const query = new URLSearchParams({ page: String(page), pageSize: "25" });
    if (statusFilter !== "all") query.set("status", statusFilter);
    if (search.trim()) query.set("search", search.trim());
    api
      .get(`/sites/${siteId}/collections/${collectionId}/entries?${query.toString()}`)
      .then((json) => {
        setEntries(json.items ?? []);
        setEntriesMeta(json.meta ?? null);
      })
      .catch(() => {
        setEntries([]);
        setEntriesMeta(null);
      })
      .finally(() => setLoading(false));
  }, [siteId, collectionId, page, statusFilter, search]);

  async function openEntryEditor(entry: CollectionEntryRow) {
    try {
      // Fetch the full record so the modal edits the freshest version.
      const detail = (await api.get(`/sites/${siteId}/collections/${collectionId}/entries/${entry.id}`)) as CollectionEntryDetail;
      setEntryModal({ open: true, entry: detail });
    } catch (err: any) {
      push("error", err?.message ?? "Could not load entry");
    }
  }

  useEffect(() => {
    if (tab === "entries") loadEntries();
  }, [tab, loadEntries]);

  /* ------------------------------------------------------------- actions */

  async function setEntryStatus(entry: CollectionEntryRow, action: "publish" | "archive" | "unarchive") {
    setBusyEntryId(entry.id);
    try {
      if (action === "publish") {
        await api.post(`/sites/${siteId}/collections/${collectionId}/entries/${entry.id}/publish`, { expectedVersion: entry.version });
        push("success", "Entry published");
      } else {
        await api.post(`/sites/${siteId}/collections/${collectionId}/entries/${entry.id}/${action}`, {});
        push("success", action === "archive" ? "Entry archived" : "Entry unarchived");
      }
      loadEntries();
      loadCollection();
    } catch (err: any) {
      if (err?.status === 403) push("error", "You don't have permission to publish entries.");
      else if (err?.status === 409) {
        push("error", "Entry changed elsewhere — reloading.");
        loadEntries();
      } else push("error", err?.message ?? "Action failed");
    } finally {
      setBusyEntryId(null);
    }
  }

  async function confirmDeleteEntry() {
    if (!deletingEntry) return;
    setDeleteEntryBusy(true);
    try {
      await api.del(`/sites/${siteId}/collections/${collectionId}/entries/${deletingEntry.id}`);
      push("success", "Entry deleted");
      setDeletingEntry(null);
      loadEntries();
    } catch (err: any) {
      push("error", err?.message ?? "Delete failed");
    } finally {
      setDeleteEntryBusy(false);
    }
  }

  async function saveSchema() {
    if (!collection) return;
    setSchemaSaving(true);
    try {
      const cleaned = schemaFields.map((field, index) => ({
        fieldKey: field.fieldKey.trim(),
        type: field.type,
        label: field.label.trim(),
        required: field.required === true,
        ...(field.type === "select" ? { options: field.options ?? [] } : {}),
        ...(field.type === "reference" ? { referenceCollectionId: field.referenceCollectionId ?? null } : {}),
        sortOrder: index,
      }));
      const updated = (await api.put(`/sites/${siteId}/collections/${collectionId}/fields`, {
        fields: cleaned,
        expectedSchemaVersion: collection.schemaVersion,
      })) as CollectionDetail;
      setCollection(updated);
      setSchemaFields(updated.fields ?? []);
      setSchemaDirty(false);
      setSettingsObj(updated.settings ?? {});
      push("success", "Schema saved");
    } catch (err: any) {
      if (err?.status === 409) {
        push("error", "Schema changed elsewhere — reloading the latest version.");
        loadCollection();
      } else push("error", err?.message ?? "Schema save failed");
    } finally {
      setSchemaSaving(false);
    }
  }

  async function saveDetails() {
    if (!collection) return;
    setDetailsSaving(true);
    try {
      const updated = (await api.patch(`/sites/${siteId}/collections/${collectionId}`, {
        name: detailsName.trim(),
        description: detailsDescription.trim(),
        hasRoutes: detailsRoutes,
      })) as CollectionDetail;
      setCollection(updated);
      setDetailsRoutes(updated.hasRoutes);
      push("success", "Details saved");
    } catch (err: any) {
      push("error", err?.message ?? "Save failed");
    } finally {
      setDetailsSaving(false);
    }
  }

  async function savePresentation() {
    if (!collection) return;
    setSettingsSaving(true);
    try {
      const updated = (await api.patch(`/sites/${siteId}/collections/${collectionId}`, {
        settings: settingsObj,
        expectedSchemaVersion: collection.schemaVersion,
      })) as CollectionDetail;
      setCollection(updated);
      setSettingsObj(updated.settings ?? {});
      push("success", "Presentation settings saved");
    } catch (err: any) {
      if (err?.status === 409) {
        push("error", "Schema changed elsewhere — reload and re-apply your settings.");
        loadCollection();
      } else push("error", err?.message ?? "Save failed");
    } finally {
      setSettingsSaving(false);
    }
  }

  /* ---------------------------------------------------------- schema edit */

  function updateSchemaField(index: number, patch: Partial<CollectionFieldDef>) {
    setSchemaFields((current) => current.map((field, i) => (i === index ? { ...field, ...patch } : field)));
    setSchemaDirty(true);
  }

  function moveSchemaField(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= schemaFields.length) return;
    setSchemaFields((current) => {
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
    setSchemaDirty(true);
    setExpandedField(target);
  }

  function addSchemaField() {
    const existing = new Set(schemaFields.map((field) => field.fieldKey));
    let n = 1;
    while (existing.has(`field_${n}`)) n += 1;
    const field: CollectionFieldDef = { fieldKey: `field_${n}`, type: "text", label: "New field", required: false };
    setSchemaFields((current) => [...current, field]);
    setSchemaDirty(true);
    setExpandedField(schemaFields.length);
  }

  function removeSchemaField(index: number) {
    setSchemaFields((current) => current.filter((_, i) => i !== index));
    setSchemaDirty(true);
    setExpandedField(null);
  }

  /* ---------------------------------------------------------------- render */

  if (loading && !collection) {
    return (
      <div className="mx-auto max-w-6xl space-y-4 px-6 py-8">
        <Skeleton className="h-10 w-72" />
        <Skeleton className="h-96" />
      </div>
    );
  }

  if (loadError || !collection) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-16">
        <EmptyState
          title="Collection unavailable"
          message={loadError ?? "This collection could not be loaded."}
          action={<Button onClick={() => router.push(`/sites/${siteId}/collections`)}>Back to collections</Button>}
        />
      </div>
    );
  }

  const publicBase = collection.hasRoutes && siteSlug ? `/s/${siteSlug}/c/${collection.slug}` : null;

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      {/* header */}
      <div className="mb-6">
        <button onClick={() => router.push(`/sites/${siteId}/collections`)} className="text-xs font-medium text-brand-600 hover:underline dark:text-brand-300">
          ← Collections
        </button>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">{collection.name}</h1>
          <span className="font-mono text-sm text-[rgb(var(--text-muted))]">/{collection.slug}</span>
          {collection.hasRoutes ? <Badge tone="green">Routes on</Badge> : <Badge tone="neutral">Routes off</Badge>}
          <Badge tone="blue">schema v{collection.schemaVersion}</Badge>
          {publicBase && (
            <a href={publicBase} target="_blank" rel="noreferrer" className="text-xs font-medium text-brand-600 hover:underline dark:text-brand-300">
              View public listing ↗
            </a>
          )}
        </div>
        {collection.description && <p className="mt-1 text-sm text-[rgb(var(--text-muted))]">{collection.description}</p>}
      </div>

      {/* tabs */}
      <div className="mb-4 flex gap-1 border-b border-[rgb(var(--border))]" role="tablist" aria-label="Collection sections">
        {(["entries", "schema", "settings"] as const).map((item) => (
          <button
            key={item}
            role="tab"
            aria-selected={tab === item}
            onClick={() => setTab(item)}
            className={`px-3 py-2 text-xs font-semibold capitalize transition-colors ${
              tab === item ? "border-b-2 border-brand-600 text-brand-700 dark:text-brand-300" : "text-[rgb(var(--text-muted))] hover:text-[rgb(var(--text))]"
            }`}
          >
            {item}
            {item === "entries" && entriesMeta ? ` (${entriesMeta.total})` : ""}
          </button>
        ))}
      </div>

      {/* ---------------------------------------------------------- entries */}
      {tab === "entries" && (
        <div>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} className="!w-36 !py-1.5 !text-xs" aria-label="Filter by status">
              <option value="all">All statuses</option>
              <option value="draft">Draft</option>
              <option value="published">Published</option>
              <option value="archived">Archived</option>
            </Select>
            <Input
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              onKeyDown={(e) => { if (e.key === "Enter") loadEntries(); }}
              placeholder="Search entries…"
              className="!w-56 !py-1.5 !text-xs"
              aria-label="Search entries"
            />
            <Button className="!py-1.5 !text-xs" onClick={loadEntries}>Search</Button>
            <Button variant="primary" className="ml-auto !py-1.5 !text-xs" onClick={() => setEntryModal({ open: true, entry: null })}>
              + New entry
            </Button>
          </div>

          {entries === null ? (
            <div className="space-y-2">
              {Array.from({ length: 4 }).map((_, index) => (
                <Skeleton key={index} className="h-14" />
              ))}
            </div>
          ) : entries.length === 0 ? (
            <EmptyState
              title="No entries yet"
              message="Create the first entry — drafts stay private until you publish them."
              action={
                <Button variant="primary" onClick={() => setEntryModal({ open: true, entry: null })}>
                  New entry
                </Button>
              }
            />
          ) : (
            <Card className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[rgb(var(--border))] text-left text-xs uppercase tracking-wider text-[rgb(var(--text-muted))]">
                    <th className="px-4 py-3 font-medium">Title</th>
                    <th className="px-4 py-3 font-medium">Slug</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="hidden px-4 py-3 font-medium md:table-cell">Updated</th>
                    <th className="px-4 py-3 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((entry) => (
                    <tr key={entry.id} className="border-b border-[rgb(var(--border))] last:border-0 hover:bg-[rgb(var(--surface-2))]">
                      <td className="max-w-64 truncate px-4 py-3 font-medium">
                        {entryTitle(collection.fields, collection.settings, entry.data ?? {}, entry.slug)}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-[rgb(var(--text-muted))]">{entry.slug}</td>
                      <td className="px-4 py-3">
                        <EntryStatusBadge entry={entry} />
                      </td>
                      <td className="hidden px-4 py-3 text-xs text-[rgb(var(--text-muted))] md:table-cell">{formatDateTime(entry.updatedAt)}</td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          <Button className="!px-2 !py-1 text-[11px]" onClick={() => openEntryEditor(entry)}>
                            Edit
                          </Button>
                          {entry.status !== "archived" && (
                            <Button
                              className="!px-2 !py-1 text-[11px]"
                              variant={entry.status === "draft" ? "primary" : "secondary"}
                              loading={busyEntryId === entry.id}
                              disabled={busyEntryId !== null || (entry.status === "published" && !entry.hasUnpublishedChanges)}
                              onClick={() => setEntryStatus(entry, "publish")}
                              title={entry.status === "draft" ? "Publish this entry" : "Republish with draft changes"}
                            >
                              {entry.status === "draft" ? "Publish" : "Republish"}
                            </Button>
                          )}
                          {entry.status === "archived" ? (
                            <Button className="!px-2 !py-1 text-[11px]" loading={busyEntryId === entry.id} disabled={busyEntryId !== null} onClick={() => setEntryStatus(entry, "unarchive")}>
                              Unarchive
                            </Button>
                          ) : (
                            <Button className="!px-2 !py-1 text-[11px]" loading={busyEntryId === entry.id} disabled={busyEntryId !== null} onClick={() => setEntryStatus(entry, "archive")}>
                              Archive
                            </Button>
                          )}
                          <Button className="!px-2 !py-1 text-[11px]" onClick={() => setRevisionsFor(entry.id)}>
                            History
                          </Button>
                          <Button className="!px-2 !py-1 text-[11px] !text-red-600 dark:!text-red-400" onClick={() => { setDeletingEntry(entry); setDeleteEntryBusy(false); }}>
                            Delete
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}

          {entriesMeta && entriesMeta.totalPages > 1 && (
            <div className="mt-3 flex items-center justify-between text-xs text-[rgb(var(--text-muted))]">
              <span>Page {entriesMeta.page} of {entriesMeta.totalPages} · {entriesMeta.total} entries</span>
              <span className="flex gap-1.5">
                <Button className="!px-2 !py-1 text-[11px]" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>← Prev</Button>
                <Button className="!px-2 !py-1 text-[11px]" disabled={page >= entriesMeta.totalPages} onClick={() => setPage((p) => p + 1)}>Next →</Button>
              </span>
            </div>
          )}
        </div>
      )}

      {/* ----------------------------------------------------------- schema */}
      {tab === "schema" && (
        <div className="space-y-3">
          <div className="rounded-lg border border-[rgb(var(--border))] bg-[rgb(var(--surface-2))] px-3 py-2 text-xs text-[rgb(var(--text-muted))]">
            Schema changes apply immediately to entry editors. Data stored under removed or renamed
            fields is kept but no longer rendered — renaming a field orphans its existing values.
          </div>

          {schemaFields.length === 0 && (
            <EmptyState title="No fields yet" message="Add your first field to shape this collection's entries." action={<Button variant="primary" onClick={addSchemaField}>Add field</Button>} />
          )}

          {schemaFields.map((field, index) => {
            const keyInvalid = field.fieldKey ? !FIELD_KEY_PATTERN.test(field.fieldKey) : true;
            const expanded = expandedField === index;
            return (
              <Card key={index} className="p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="flex flex-col">
                    <button onClick={() => moveSchemaField(index, -1)} disabled={index === 0} className="rounded px-1 text-[10px] text-[rgb(var(--text-muted))] hover:bg-[rgb(var(--surface-3))] disabled:opacity-30" aria-label="Move field up">↑</button>
                    <button onClick={() => moveSchemaField(index, 1)} disabled={index === schemaFields.length - 1} className="rounded px-1 text-[10px] text-[rgb(var(--text-muted))] hover:bg-[rgb(var(--surface-3))] disabled:opacity-30" aria-label="Move field down">↓</button>
                  </span>
                  <Badge tone="blue">{FIELD_TYPE_LABELS[field.type] ?? field.type}</Badge>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">
                      {field.label || "—"}
                      {field.required ? <span className="ml-1 text-red-500">*</span> : null}
                    </span>
                    <span className={`block truncate font-mono text-[10px] ${keyInvalid ? "text-red-500" : "text-[rgb(var(--text-muted))]"}`}>
                      {field.fieldKey || "(missing key)"}
                      {keyInvalid && field.fieldKey ? " — lowercase letters, digits, underscores; start with a letter" : ""}
                    </span>
                  </span>
                  {field.type === "select" && <span className="text-[10px] text-[rgb(var(--text-muted))]">{(field.options ?? []).length} options</span>}
                  {field.type === "reference" && (
                    <span className="text-[10px] text-[rgb(var(--text-muted))]">
                      → {siteCollections.find((c) => c.id === field.referenceCollectionId)?.name ?? "—"}
                    </span>
                  )}
                  <Button className="!px-2 !py-1 text-[10px]" onClick={() => setExpandedField(expanded ? null : index)}>
                    {expanded ? "Close" : "Edit"}
                  </Button>
                  <Button className="!px-2 !py-1 text-[10px] !text-red-600 dark:!text-red-400" onClick={() => removeSchemaField(index)}>
                    Remove
                  </Button>
                </div>

                {expanded && (
                  <div className="mt-3 grid gap-3 border-t border-[rgb(var(--border))] pt-3 sm:grid-cols-2">
                    <Field label="Label">
                      <Input value={field.label} maxLength={160} onChange={(e) => updateSchemaField(index, { label: e.target.value })} className="!py-1.5 !text-xs" />
                    </Field>
                    <Field label="Field key" hint="Submission key — cannot be changed without orphaning data.">
                      <Input
                        value={field.fieldKey}
                        maxLength={64}
                        onChange={(e) => updateSchemaField(index, { fieldKey: e.target.value.trim().toLowerCase().replace(/[^a-z0-9_]/g, "_") })}
                        className="!py-1.5 font-mono !text-xs"
                      />
                    </Field>
                    <Field label="Type">
                      <Select
                        value={field.type}
                        onChange={(e) => updateSchemaField(index, { type: e.target.value as CollectionFieldDef["type"], options: e.target.value === "select" ? (field.options ?? [{ label: "Option 1", value: "option-1" }]) : undefined, referenceCollectionId: e.target.value === "reference" ? (field.referenceCollectionId ?? siteCollections.find((c) => c.id !== collection.id)?.id ?? null) : undefined })}
                        className="!py-1.5 !text-xs"
                      >
                        {Object.entries(FIELD_TYPE_LABELS).map(([value, label]) => (
                          <option key={value} value={value}>
                            {label}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <label className="flex items-center justify-between gap-2 pt-5 text-xs">
                      <span className="font-medium">Required</span>
                      <Toggle checked={field.required === true} onChange={(required) => updateSchemaField(index, { required })} label="Required" />
                    </label>

                    {field.type === "select" && (
                      <div className="sm:col-span-2">
                        <span className="mb-1 block text-xs font-medium">Options</span>
                        <div className="space-y-1.5">
                          {(field.options ?? []).map((option, optionIndex) => (
                            <div key={optionIndex} className="flex items-center gap-1.5">
                              <Input
                                value={option.label}
                                maxLength={160}
                                aria-label={`Option ${optionIndex + 1} label`}
                                onChange={(e) => {
                                  const options = (field.options ?? []).map((item, i) => (i === optionIndex ? { ...item, label: e.target.value } : item));
                                  updateSchemaField(index, { options });
                                }}
                                className="!py-1 !text-[11px]"
                              />
                              <Input
                                value={option.value}
                                maxLength={160}
                                aria-label={`Option ${optionIndex + 1} value`}
                                onChange={(e) => {
                                  const options = (field.options ?? []).map((item, i) => (i === optionIndex ? { ...item, value: e.target.value.replace(/[^a-z0-9_-]/gi, "-") } : item));
                                  updateSchemaField(index, { options });
                                }}
                                className="!w-32 !py-1 font-mono !text-[11px]"
                              />
                              <button
                                onClick={() => updateSchemaField(index, { options: (field.options ?? []).filter((_, i) => i !== optionIndex) })}
                                className="rounded px-1 text-red-600 hover:bg-red-500/10 dark:text-red-400"
                                aria-label={`Remove option ${optionIndex + 1}`}
                              >
                                ✕
                              </button>
                            </div>
                          ))}
                          <Button
                            className="!px-2 !py-1 text-[10px]"
                            disabled={(field.options ?? []).length >= 50}
                            onClick={() => {
                              const n = (field.options ?? []).length + 1;
                              updateSchemaField(index, { options: [...(field.options ?? []), { label: `Option ${n}`, value: `option-${n}` }] });
                            }}
                          >
                            + Add option
                          </Button>
                        </div>
                      </div>
                    )}

                    {field.type === "reference" && (
                      <Field label="Target collection">
                        <Select
                          value={field.referenceCollectionId ?? ""}
                          onChange={(e) => updateSchemaField(index, { referenceCollectionId: e.target.value || null })}
                          className="!py-1.5 !text-xs"
                        >
                          <option value="">— choose —</option>
                          {siteCollections
                            .filter((c) => c.id !== collection.id)
                            .map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name} (/{c.slug})
                              </option>
                            ))}
                        </Select>
                      </Field>
                    )}
                  </div>
                )}
              </Card>
            );
          })}

          <div className="flex flex-wrap items-center gap-2">
            <Button className="!py-1.5 !text-xs" onClick={addSchemaField} disabled={schemaFields.length >= 60}>
              + Add field
            </Button>
            {schemaDirty && <Badge tone="amber">Unsaved schema changes</Badge>}
            <Button
              variant="primary"
              className="ml-auto !py-1.5 !text-xs"
              loading={schemaSaving}
              disabled={!schemaDirty || schemaFields.length === 0 || schemaFields.some((field) => !FIELD_KEY_PATTERN.test(field.fieldKey) || field.label.trim().length < 1)}
              onClick={saveSchema}
            >
              Save schema
            </Button>
          </div>
        </div>
      )}

      {/* --------------------------------------------------------- settings */}
      {tab === "settings" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="space-y-3 p-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[rgb(var(--text-muted))]">Details</h2>
            <Field label="Name">
              <Input value={detailsName} maxLength={160} onChange={(e) => setDetailsName(e.target.value)} className="!py-1.5 !text-xs" />
            </Field>
            <Field label="Description">
              <Textarea value={detailsDescription} maxLength={500} rows={2} onChange={(e) => setDetailsDescription(e.target.value)} className="!text-xs" />
            </Field>
            <label className="flex items-center justify-between gap-2 text-xs">
              <span>
                <span className="font-medium">Public routes</span>
                <span className="block text-[rgb(var(--text-muted))]">Serve /c/{collection.slug} listing + entry pages on the published site</span>
              </span>
              <Toggle checked={detailsRoutes} onChange={setDetailsRoutes} label="Public routes" />
            </label>
            <div className="flex justify-end">
              <Button className="!py-1.5 !text-xs" loading={detailsSaving} disabled={detailsSaving || detailsName.trim().length < 2} onClick={saveDetails}>
                Save details
              </Button>
            </div>
          </Card>

          <Card className="space-y-3 p-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[rgb(var(--text-muted))]">Presentation</h2>
            <p className="text-[11px] text-[rgb(var(--text-muted))]">
              Controls how the listing/detail templates and collection-list blocks resolve titles, excerpts, covers and bodies.
            </p>
            <div className="grid grid-cols-2 gap-2">
              {([
                ["titleField", "Title field"],
                ["slugField", "Slug source field"],
                ["excerptField", "Excerpt field"],
                ["imageField", "Cover image field"],
                ["bodyField", "Body field"],
              ] as const).map(([key, label]) => (
                <Field key={key} label={label}>
                  <Select
                    value={(settingsObj[key] as string) ?? ""}
                    onChange={(e) => setSettingsObj((current) => ({ ...current, [key]: e.target.value || undefined }))}
                    className="!py-1.5 !text-xs"
                  >
                    <option value="">— none —</option>
                    {collection.fields.map((field) => (
                      <option key={field.fieldKey} value={field.fieldKey}>
                        {field.label} ({field.fieldKey})
                      </option>
                    ))}
                  </Select>
                </Field>
              ))}
              <Field label="List layout">
                <Select value={settingsObj.listLayout ?? "cards"} onChange={(e) => setSettingsObj((current) => ({ ...current, listLayout: e.target.value as CollectionSettings["listLayout"] }))} className="!py-1.5 !text-xs">
                  {LIST_LAYOUTS.map((layout) => (
                    <option key={layout} value={layout}>
                      {layout}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Order by">
                <Select value={settingsObj.listOrderBy ?? "published-desc"} onChange={(e) => setSettingsObj((current) => ({ ...current, listOrderBy: e.target.value as CollectionSettings["listOrderBy"] }))} className="!py-1.5 !text-xs">
                  {LIST_ORDERS.map((order) => (
                    <option key={order} value={order}>
                      {order}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="List page size (1-48)">
                <Input type="number" min={1} max={48} value={settingsObj.listPageSize ?? 12} onChange={(e) => setSettingsObj((current) => ({ ...current, listPageSize: Math.min(48, Math.max(1, Number(e.target.value) || 12)) }))} className="!py-1.5 !text-xs" />
              </Field>
              <Field label="List columns (1-4)">
                <Input type="number" min={1} max={4} value={settingsObj.listColumns ?? 3} onChange={(e) => setSettingsObj((current) => ({ ...current, listColumns: Math.min(4, Math.max(1, Number(e.target.value) || 3)) }))} className="!py-1.5 !text-xs" />
              </Field>
            </div>
            <div className="flex justify-end">
              <Button variant="primary" className="!py-1.5 !text-xs" loading={settingsSaving} disabled={settingsSaving} onClick={savePresentation}>
                Save presentation
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* entry editor */}
      <EntryEditorModal
        open={entryModal.open}
        onClose={() => setEntryModal({ open: false, entry: null })}
        collection={collection}
        siteId={siteId}
        entry={entryModal.entry}
        onSaved={() => {
          loadEntries();
          loadCollection();
        }}
      />

      <ConfirmDialog
        open={deletingEntry !== null}
        onClose={() => setDeletingEntry(null)}
        onConfirm={confirmDeleteEntry}
        busy={deleteEntryBusy}
        danger
        title="Delete entry"
        message={deletingEntry ? `"${deletingEntry.slug}" will be removed from the site. Published pages referencing this collection will no longer show it.` : ""}
        confirmLabel="Delete"
      />

      <RevisionsDrawer
        open={revisionsFor !== null}
        onClose={() => setRevisionsFor(null)}
        basePath={revisionsFor ? `/sites/${siteId}/collections/${collectionId}/entries/${revisionsFor}` : ""}
        onRestored={() => {
          loadEntries();
          loadCollection();
        }}
      />
    </div>
  );
}
