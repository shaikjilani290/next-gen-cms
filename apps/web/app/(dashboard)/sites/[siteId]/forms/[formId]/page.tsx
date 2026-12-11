"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import type { ContentBlock } from "@yourcms/shared-types";
import { api, BASE, getAccessToken } from "@/lib/api";
import { Badge, Button, Card, ConfirmDialog, EmptyState, Field, Input, Modal, Select, Skeleton, Textarea, Toggle, formatDateTime, useToast } from "@/components/ui";
import { RevisionsDrawer } from "@/components/builder/revisions";
import { ComponentPreviewModal } from "@/components/component-preview-modal";
import type {
  FormDetail,
  FormFieldDef,
  FormSettings,
  FormSubmissionDetail,
  FormSubmissionRow,
  PublishedFormEntry,
} from "@/lib/types";

type Tab = "fields" | "settings" | "submissions";

const FIELD_TYPE_LABELS: Record<string, string> = {
  text: "Text",
  email: "Email",
  phone: "Phone",
  number: "Number",
  textarea: "Textarea",
  select: "Dropdown",
  radio: "Radio group",
  checkbox: "Checkbox",
  consent: "Consent",
  date: "Date",
  time: "Time",
  url: "URL",
  hidden: "Hidden",
};

const TEXTUAL_TYPES = ["text", "email", "phone", "url", "textarea"];
const PATTERNABLE_TYPES = ["text", "phone", "url"];

function StatusBadge({ form }: { form: FormDetail }) {
  if (form.status === "archived") return <Badge tone="red">Archived</Badge>;
  if (form.status === "published") {
    return form.hasUnpublishedChanges ? <Badge tone="amber">Draft changes</Badge> : <Badge tone="green">Published</Badge>;
  }
  return <Badge tone="neutral">Draft</Badge>;
}

function SubmissionBadge({ status }: { status: FormSubmissionRow["status"] }) {
  const tones = { new: "blue", read: "neutral", replied: "green", spam: "red", archived: "neutral" } as const;
  return <Badge tone={tones[status] ?? "neutral"}>{status}</Badge>;
}

function uniqueKey(base: string, existing: Set<string>): string {
  let candidate = base;
  let n = 2;
  while (existing.has(candidate)) {
    candidate = `${base}_${n}`;
    n += 1;
  }
  return candidate;
}

export default function FormEditorPage() {
  const params = useParams<{ siteId: string; formId: string }>();
  const siteId = params.siteId;
  const formId = params.formId;
  const router = useRouter();
  const { push } = useToast();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<FormDetail | null>(null);

  const [tab, setTab] = useState<Tab>("fields");
  const [name, setName] = useState("");
  const [fields, setFields] = useState<FormFieldDef[]>([]);
  const [settings, setSettings] = useState<FormSettings>({});
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);

  const [newType, setNewType] = useState("text");
  const [revisionsOpen, setRevisionsOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [tokens, setTokens] = useState<Record<string, unknown> | null>(null);
  const dragIndex = useRef<number | null>(null);

  // submissions state
  const [submissions, setSubmissions] = useState<FormSubmissionRow[] | null>(null);
  const [subMeta, setSubMeta] = useState<{ page: number; pageSize: number; total: number; totalPages: number } | null>(null);
  const [subStatus, setSubStatus] = useState("all");
  const [subSearch, setSubSearch] = useState("");
  const [subPage, setSubPage] = useState(1);
  const [subBusy, setSubBusy] = useState(false);
  const [selectedSubs, setSelectedSubs] = useState<Set<string>>(new Set());
  const [subDetail, setSubDetail] = useState<FormSubmissionDetail | null>(null);
  const [bulkAction, setBulkAction] = useState<"delete" | null>(null);

  const load = useCallback(() => {
    setError(null);
    api
      .get(`/sites/${siteId}/forms/${formId}`)
      .then((json: FormDetail) => {
        setForm(json);
        setName(json.name);
        setFields(structuredClone(json.fields ?? []));
        setSettings(structuredClone(json.settings ?? {}) as FormSettings);
        setSelectedKey((previous) => previous && (json.fields ?? []).some((f) => f.key === previous) ? previous : null);
        setDirty(false);
      })
      .catch((err) => {
        setError(err?.message ?? "Failed to load form");
      })
      .finally(() => setLoading(false));
  }, [siteId, formId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    api
      .get(`/sites/${siteId}/theme/styles`)
      .then((styles) => {
        const light = (styles?.tokens?.light ?? styles?.tokens) as Record<string, unknown> | undefined;
        if (light && typeof light === "object") setTokens(light);
      })
      .catch(() => undefined);
  }, [siteId]);

  // Unsaved-changes guard.
  useEffect(() => {
    const handler = (event: BeforeUnloadEvent) => {
      if (dirty) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  const markDirty = useCallback(() => setDirty(true), []);

  const updateField = useCallback(
    (key: string, patch: Partial<FormFieldDef>) => {
      setFields((current) => current.map((field) => (field.key === key ? { ...field, ...patch } : field)));
      markDirty();
    },
    [markDirty],
  );

  const selected = useMemo(() => fields.find((field) => field.key === selectedKey) ?? null, [fields, selectedKey]);

  function addField() {
    const existing = new Set(fields.map((field) => field.key));
    const typeLabel = FIELD_TYPE_LABELS[newType] ?? newType;
    const key = uniqueKey(`field_${newType}`.replace(/[^a-z0-9_]/g, "_"), existing);
    const field: FormFieldDef = { key, type: newType as FormFieldDef["type"], label: `New ${typeLabel.toLowerCase()} field`, required: false };
    if (newType === "select" || newType === "radio") {
      field.options = [
        { label: "Option 1", value: "option-1" },
        { label: "Option 2", value: "option-2" },
      ];
    }
    if (newType === "consent") field.consentLabel = "I agree.";
    if (newType === "hidden") field.hiddenValue = "";
    setFields((current) => [...current, field]);
    setSelectedKey(key);
    markDirty();
  }

  function removeField(key: string) {
    setFields((current) => current.filter((field) => field.key !== key));
    setSelectedKey((current) => (current === key ? null : current));
    markDirty();
  }

  function moveField(from: number, to: number) {
    if (to < 0 || to >= fields.length || from === to) return;
    setFields((current) => {
      const next = [...current];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
    markDirty();
  }

  async function save(silent = false): Promise<FormDetail | null> {
    if (!form) return null;
    setSaving(true);
    try {
      const updated = (await api.patch(`/sites/${siteId}/forms/${formId}`, {
        name: name.trim(),
        fields,
        settings,
        expectedVersion: form.draftVersion,
      })) as FormDetail;
      setForm(updated);
      setFields(structuredClone(updated.fields ?? []));
      setSettings(structuredClone(updated.settings ?? {}) as FormSettings);
      setDirty(false);
      if (!silent) push("success", "Draft saved");
      return updated;
    } catch (err: any) {
      if (err?.status === 409) {
        push("error", "This form was changed elsewhere — reloading the latest draft.");
        load();
      } else {
        push("error", err?.message ?? "Save failed");
      }
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function publish() {
    if (!form) return;
    setPublishing(true);
    try {
      let current = form;
      if (dirty) {
        const saved = await save(true);
        if (!saved) return;
        current = saved;
      }
      const updated = (await api.post(`/sites/${siteId}/forms/${formId}/publish`, { expectedVersion: current.draftVersion })) as FormDetail;
      setForm(updated);
      setDirty(false);
      push("success", "Form published — pages referencing it now accept submissions");
    } catch (err: any) {
      if (err?.status === 409) {
        push("error", "Draft changed elsewhere — reload and try again.");
        load();
      } else {
        push("error", err?.message ?? "Publish failed");
      }
    } finally {
      setPublishing(false);
    }
  }

  /* ------------------------------------------------------------ submissions */

  const loadSubmissions = useCallback(() => {
    const query = new URLSearchParams({ page: String(subPage), pageSize: "25" });
    if (subStatus !== "all") query.set("status", subStatus);
    if (subSearch.trim()) query.set("search", subSearch.trim());
    setSubmissions(null);
    api
      .get(`/sites/${siteId}/forms/${formId}/submissions?${query.toString()}`)
      .then((json) => {
        setSubmissions(json.items ?? []);
        setSubMeta(json.meta ?? null);
      })
      .catch(() => {
        setSubmissions([]);
        setSubMeta(null);
      });
  }, [siteId, formId, subPage, subStatus, subSearch]);

  useEffect(() => {
    if (tab === "submissions") loadSubmissions();
  }, [tab, loadSubmissions]);

  async function setSubmissionStatus(submission: FormSubmissionRow, status: string) {
    setSubBusy(true);
    try {
      await api.patch(`/sites/${siteId}/forms/${formId}/submissions/${submission.id}`, { status });
      push("success", `Marked ${status}`);
      setSubDetail(null);
      loadSubmissions();
    } catch (err: any) {
      push("error", err?.message ?? "Update failed");
    } finally {
      setSubBusy(false);
    }
  }

  async function openSubmissionDetail(id: string) {
    try {
      const detail = (await api.get(`/sites/${siteId}/forms/${formId}/submissions/${id}`)) as FormSubmissionDetail;
      setSubDetail(detail);
    } catch (err: any) {
      push("error", err?.message ?? "Could not load submission");
    }
  }

  async function runBulk(action: "status" | "delete", status?: string) {
    const ids = [...selectedSubs];
    if (ids.length === 0) return;
    setSubBusy(true);
    try {
      if (action === "delete") {
        for (const id of ids) await api.del(`/sites/${siteId}/forms/${formId}/submissions/${id}`);
        push("success", `${ids.length} submission(s) deleted`);
      } else {
        await api.post(`/sites/${siteId}/forms/${formId}/submissions/bulk`, { ids, action: "status", status });
        push("success", `${ids.length} submission(s) marked ${status}`);
      }
      setSelectedSubs(new Set());
      setBulkAction(null);
      loadSubmissions();
    } catch (err: any) {
      push("error", err?.message ?? "Bulk action failed");
    } finally {
      setSubBusy(false);
    }
  }

  async function exportCsv() {
    if (!form) return;
    setSubBusy(true);
    try {
      const response = await fetch(`${BASE}/sites/${siteId}/forms/${formId}/submissions.csv`, {
        headers: { authorization: `Bearer ${getAccessToken() ?? ""}` },
      });
      if (!response.ok) throw new Error(`Export failed (${response.status})`);
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${form.name.replace(/[^a-z0-9]+/gi, "-").toLowerCase() || "form"}-submissions.csv`;
      anchor.click();
      URL.revokeObjectURL(url);
      push("success", "CSV exported");
    } catch (err: any) {
      push("error", err?.message ?? "CSV export failed");
    } finally {
      setSubBusy(false);
    }
  }

  /* --------------------------------------------------------------- preview */

  const previewBlocks = useMemo<ContentBlock[]>(() => {
    if (!form) return [];
    return [
      {
        id: "formPreviewBlock1",
        type: "form",
        version: 1,
        props: { formId: "__preview", layout: "stacked", showLabels: true },
      } as ContentBlock,
    ];
  }, [form]);

  const previewForms = useMemo(() => {
    const result: Record<string, PublishedFormEntry> = {};
    if (form) {
      result.__preview = {
        id: "__preview",
        name: form.name,
        publicKey: null, // preview mode: the runtime never submits real data
        fields,
        settings,
        publishedVersion: form.publishedVersion,
        disabled: false,
      };
    }
    return result;
  }, [form, fields, settings]);

  /* ---------------------------------------------------------------- render */

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl space-y-4 px-6 py-8">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-96" />
      </div>
    );
  }

  if (error || !form) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-16">
        <EmptyState title="Form unavailable" message={error ?? "This form could not be loaded."} action={<Button onClick={() => router.push(`/sites/${siteId}/forms`)}>Back to forms</Button>} />
      </div>
    );
  }

  const existingKeys = new Set(fields.map((field) => field.key));

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      {/* header */}
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <button onClick={() => router.push(`/sites/${siteId}/forms`)} className="text-xs font-medium text-brand-600 hover:underline dark:text-brand-300">
            ← Forms
          </button>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <input
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                markDirty();
              }}
              maxLength={160}
              aria-label="Form name"
              className="min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-2 py-1 text-2xl font-semibold tracking-tight hover:border-[rgb(var(--border))] focus:border-brand-500 focus:outline-none"
            />
            <StatusBadge form={form} />
            {dirty && <Badge tone="blue">Unsaved</Badge>}
          </div>
          <p className="mt-1 px-2 text-xs text-[rgb(var(--text-muted))]">
            draft v{form.draftVersion}
            {form.status !== "draft" ? ` · published v${form.publishedVersion}` : ""} · {form.submissionCount} submission{form.submissionCount === 1 ? "" : "s"} · retention {form.retentionDays}d
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Button className="!px-2.5 !py-1.5 text-xs" onClick={() => setPreviewOpen(true)}>
            Preview
          </Button>
          <Button className="!px-2.5 !py-1.5 text-xs" onClick={() => setRevisionsOpen(true)}>
            History
          </Button>
          <Button className="!px-2.5 !py-1.5 text-xs" loading={saving} disabled={!dirty || name.trim().length < 2} onClick={() => save()}>
            Save draft
          </Button>
          <Button variant="primary" className="!px-3 !py-1.5 text-xs" loading={publishing} disabled={form.status === "archived" || (fields.length === 0 && !dirty)} onClick={publish}>
            Publish
          </Button>
        </div>
      </div>

      {form.status === "archived" && (
        <div className="mb-4 rounded-lg border border-red-400/40 bg-red-500/10 px-4 py-3 text-sm text-red-600 dark:text-red-400">
          This form is archived — published pages show a “no longer accepting submissions” notice and the submission endpoint is
          disabled. Unarchive it from the forms list to resume collecting.
        </div>
      )}

      {/* tabs */}
      <div className="mb-4 flex gap-1 border-b border-[rgb(var(--border))]" role="tablist" aria-label="Form editor sections">
        {(["fields", "settings", "submissions"] as const).map((item) => (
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
            {item === "submissions" && form.submissionCount > 0 ? ` (${form.submissionCount})` : ""}
          </button>
        ))}
      </div>

      {/* ---------------------------------------------------------- fields */}
      {tab === "fields" && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
          <Card className="p-4">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <Select value={newType} onChange={(e) => setNewType(e.target.value)} className="!w-44 !py-1.5 !text-xs" aria-label="New field type">
                {Object.entries(FIELD_TYPE_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
              <Button className="!px-2.5 !py-1.5 text-xs" onClick={addField}>
                + Add field
              </Button>
              <span className="ml-auto text-[11px] text-[rgb(var(--text-muted))]">Drag rows or use ↑↓ to reorder</span>
            </div>

            {fields.length === 0 ? (
              <p className="rounded-lg border border-dashed border-[rgb(var(--border))] px-3 py-8 text-center text-xs text-[rgb(var(--text-muted))]">
                No fields yet — add your first field above.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {fields.map((field, index) => (
                  <li
                    key={field.key}
                    draggable
                    onDragStart={() => {
                      dragIndex.current = index;
                    }}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (dragIndex.current !== null) moveField(dragIndex.current, index);
                      dragIndex.current = null;
                    }}
                    onClick={() => setSelectedKey(field.key)}
                    className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2 text-xs transition-colors ${
                      selectedKey === field.key ? "border-brand-500 bg-brand-500/5" : "border-[rgb(var(--border))] hover:bg-[rgb(var(--surface-2))]"
                    }`}
                  >
                    <span className="cursor-grab text-[rgb(var(--text-muted))]" aria-hidden>
                      ⠿
                    </span>
                    <span className="flex flex-col">
                      <span className="font-medium">
                        {field.label}
                        {field.required ? <span className="ml-1 text-red-500">*</span> : null}
                      </span>
                      <span className="font-mono text-[10px] text-[rgb(var(--text-muted))]">
                        {FIELD_TYPE_LABELS[field.type] ?? field.type} · {field.key}
                      </span>
                    </span>
                    <span className="ml-auto flex items-center gap-0.5">
                      <button onClick={(e) => { e.stopPropagation(); moveField(index, index - 1); }} disabled={index === 0} className="rounded px-1 py-0.5 text-[rgb(var(--text-muted))] hover:bg-[rgb(var(--surface-3))] disabled:opacity-30" aria-label="Move up">↑</button>
                      <button onClick={(e) => { e.stopPropagation(); moveField(index, index + 1); }} disabled={index === fields.length - 1} className="rounded px-1 py-0.5 text-[rgb(var(--text-muted))] hover:bg-[rgb(var(--surface-3))] disabled:opacity-30" aria-label="Move down">↓</button>
                      <button onClick={(e) => { e.stopPropagation(); removeField(field.key); }} className="rounded px-1.5 py-0.5 text-red-600 hover:bg-red-500/10 dark:text-red-400" aria-label={`Delete ${field.label}`}>✕</button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {/* property panel */}
          <Card className="h-fit p-4">
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-[rgb(var(--text-muted))]">Field settings</h2>
            {!selected ? (
              <p className="text-xs text-[rgb(var(--text-muted))]">Select a field to edit its properties.</p>
            ) : (
              <div className="space-y-3">
                <Field label="Label">
                  <Input value={selected.label} maxLength={160} onChange={(e) => updateField(selected.key, { label: e.target.value })} className="!py-1.5 !text-xs" />
                </Field>
                <Field label="Key" hint="Stored submission key — lowercase, digits, underscores.">
                  <Input
                    value={selected.key}
                    maxLength={64}
                    onChange={(e) => {
                      const nextKey = e.target.value.trim().toLowerCase().replace(/[^a-z0-9_]/g, "_");
                      if (!nextKey || nextKey === selected.key) return;
                      if (existingKeys.has(nextKey)) {
                        push("error", `Key "${nextKey}" is already used`);
                        return;
                      }
                      setFields((current) => current.map((field) => (field.key === selected.key ? { ...field, key: nextKey } : field)));
                      setSelectedKey(nextKey);
                      markDirty();
                    }}
                    className="!py-1.5 font-mono !text-xs"
                  />
                </Field>
                <label className="flex items-center justify-between text-xs">
                  <span className="font-medium">Required</span>
                  <Toggle checked={selected.required === true} onChange={(required) => updateField(selected.key, { required })} label="Required" />
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Width">
                    <Select value={selected.width ?? "full"} onChange={(e) => updateField(selected.key, { width: e.target.value as "full" | "half" })} className="!py-1.5 !text-xs">
                      <option value="full">Full</option>
                      <option value="half">Half</option>
                    </Select>
                  </Field>
                  {PATTERNABLE_TYPES.includes(selected.type) && (
                    <Field label="Pattern">
                      <Select value={selected.pattern ?? "none"} onChange={(e) => updateField(selected.key, { pattern: e.target.value === "none" ? undefined : e.target.value })} className="!py-1.5 !text-xs">
                        <option value="none">None</option>
                        <option value="alphanumeric">Alphanumeric</option>
                        <option value="numeric">Numeric</option>
                        <option value="postal">Postal code</option>
                        <option value="phone">Phone</option>
                      </Select>
                    </Field>
                  )}
                </div>
                {TEXTUAL_TYPES.includes(selected.type) && (
                  <>
                    <Field label="Placeholder">
                      <Input value={selected.placeholder ?? ""} maxLength={160} onChange={(e) => updateField(selected.key, { placeholder: e.target.value })} className="!py-1.5 !text-xs" />
                    </Field>
                    <Field label="Default value">
                      <Input value={selected.defaultValue ?? ""} maxLength={500} onChange={(e) => updateField(selected.key, { defaultValue: e.target.value })} className="!py-1.5 !text-xs" />
                    </Field>
                    <div className="grid grid-cols-2 gap-2">
                      <Field label="Min length">
                        <Input type="number" min={0} max={10000} value={selected.minLength ?? ""} onChange={(e) => updateField(selected.key, { minLength: e.target.value === "" ? undefined : Number(e.target.value) })} className="!py-1.5 !text-xs" />
                      </Field>
                      <Field label="Max length">
                        <Input type="number" min={1} max={10000} value={selected.maxLength ?? ""} onChange={(e) => updateField(selected.key, { maxLength: e.target.value === "" ? undefined : Number(e.target.value) })} className="!py-1.5 !text-xs" />
                      </Field>
                    </div>
                  </>
                )}
                {selected.type === "number" && (
                  <div className="grid grid-cols-2 gap-2">
                    <Field label="Min">
                      <Input type="number" value={selected.min ?? ""} onChange={(e) => updateField(selected.key, { min: e.target.value === "" ? undefined : Number(e.target.value) })} className="!py-1.5 !text-xs" />
                    </Field>
                    <Field label="Max">
                      <Input type="number" value={selected.max ?? ""} onChange={(e) => updateField(selected.key, { max: e.target.value === "" ? undefined : Number(e.target.value) })} className="!py-1.5 !text-xs" />
                    </Field>
                  </div>
                )}
                {(selected.type === "select" || selected.type === "radio") && (
                  <div>
                    <span className="mb-1 block text-xs font-medium">Options</span>
                    <div className="space-y-1.5">
                      {(selected.options ?? []).map((option, optionIndex) => (
                        <div key={optionIndex} className="flex items-center gap-1.5">
                          <Input
                            value={option.label}
                            maxLength={160}
                            aria-label={`Option ${optionIndex + 1} label`}
                            onChange={(e) => {
                              const options = (selected.options ?? []).map((entry, idx) => (idx === optionIndex ? { ...entry, label: e.target.value } : entry));
                              updateField(selected.key, { options });
                            }}
                            className="!py-1 !text-[11px]"
                          />
                          <Input
                            value={option.value}
                            maxLength={160}
                            aria-label={`Option ${optionIndex + 1} value`}
                            onChange={(e) => {
                              const options = (selected.options ?? []).map((entry, idx) => (idx === optionIndex ? { ...entry, value: e.target.value.replace(/[^a-z0-9_-]/gi, "-") } : entry));
                              updateField(selected.key, { options });
                            }}
                            className="!w-24 !py-1 font-mono !text-[11px]"
                          />
                          <button
                            onClick={() => updateField(selected.key, { options: (selected.options ?? []).filter((_, idx) => idx !== optionIndex) })}
                            className="rounded px-1 text-red-600 hover:bg-red-500/10 dark:text-red-400"
                            aria-label={`Remove option ${optionIndex + 1}`}
                          >
                            ✕
                          </button>
                        </div>
                      ))}
                      <Button
                        className="!px-2 !py-1 text-[10px]"
                        disabled={(selected.options ?? []).length >= 50}
                        onClick={() => {
                          const n = (selected.options ?? []).length + 1;
                          updateField(selected.key, { options: [...(selected.options ?? []), { label: `Option ${n}`, value: `option-${n}` }] });
                        }}
                      >
                        + Add option
                      </Button>
                    </div>
                  </div>
                )}
                {selected.type === "consent" && (
                  <Field label="Consent text" hint="Shown next to the checkbox.">
                    <Input value={selected.consentLabel ?? ""} maxLength={160} onChange={(e) => updateField(selected.key, { consentLabel: e.target.value })} className="!py-1.5 !text-xs" />
                  </Field>
                )}
                {selected.type === "hidden" && (
                  <Field label="Hidden value" hint="Managed value embedded in the rendered form.">
                    <Input value={selected.hiddenValue ?? ""} maxLength={200} onChange={(e) => updateField(selected.key, { hiddenValue: e.target.value })} className="!py-1.5 font-mono !text-xs" />
                  </Field>
                )}
                <Field label="Help text">
                  <Input value={selected.helpText ?? ""} maxLength={500} onChange={(e) => updateField(selected.key, { helpText: e.target.value })} className="!py-1.5 !text-xs" />
                </Field>
                <Field label="Custom error message">
                  <Input value={selected.errorMessage ?? ""} maxLength={200} onChange={(e) => updateField(selected.key, { errorMessage: e.target.value })} className="!py-1.5 !text-xs" />
                </Field>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* -------------------------------------------------------- settings */}
      {tab === "settings" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="space-y-3 p-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[rgb(var(--text-muted))]">After submission</h2>
            <Field label="Success message">
              <Textarea value={settings.successMessage ?? ""} maxLength={500} rows={2} onChange={(e) => { setSettings((s) => ({ ...s, successMessage: e.target.value })); markDirty(); }} className="!text-xs" />
            </Field>
            <Field label="Submit button label">
              <Input value={settings.submitLabel ?? ""} maxLength={60} onChange={(e) => { setSettings((s) => ({ ...s, submitLabel: e.target.value })); markDirty(); }} className="!py-1.5 !text-xs" />
            </Field>
            <Field label="Redirect URL" hint="Relative path only (e.g. /thanks). Used for the no-JavaScript fallback.">
              <Input value={settings.redirectUrl ?? ""} maxLength={500} placeholder="/thanks" onChange={(e) => { setSettings((s) => ({ ...s, redirectUrl: e.target.value })); markDirty(); }} className="!py-1.5 !text-xs" />
            </Field>
          </Card>
          <Card className="space-y-3 p-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[rgb(var(--text-muted))]">Notifications & retention</h2>
            <label className="flex items-center justify-between text-xs">
              <span className="font-medium">Email notifications</span>
              <Toggle
                checked={settings.notifications?.enabled === true}
                onChange={(enabled) => { setSettings((s) => ({ ...s, notifications: { ...s.notifications, enabled } })); markDirty(); }}
                label="Email notifications"
              />
            </label>
            {settings.notifications?.enabled && (
              <Field label="Notify email" hint="Development mail adapter stores messages locally — it never claims external delivery.">
                <Input
                  type="email"
                  value={settings.notifications?.email ?? ""}
                  maxLength={200}
                  placeholder="team@example.com"
                  onChange={(e) => { setSettings((s) => ({ ...s, notifications: { ...s.notifications, email: e.target.value } })); markDirty(); }}
                  className="!py-1.5 !text-xs"
                />
              </Field>
            )}
            <Field label="Retention (days)" hint="Submissions older than this are candidates for purging (policy shown to admins).">
              <Input
                type="number"
                min={1}
                max={3650}
                value={settings.retentionDays ?? form.retentionDays}
                onChange={(e) => { setSettings((s) => ({ ...s, retentionDays: e.target.value === "" ? undefined : Number(e.target.value) })); markDirty(); }}
                className="!py-1.5 !text-xs"
              />
            </Field>
            <div className="rounded-lg border border-[rgb(var(--border))] bg-[rgb(var(--surface-2))] px-3 py-2 text-[11px] text-[rgb(var(--text-muted))]">
              Anti-spam honeypot field: <span className="font-mono">{settings.honeypotField ?? "(generated on publish)"}</span> — managed
              automatically, never rendered visibly.
            </div>
          </Card>
        </div>
      )}

      {/* ----------------------------------------------------- submissions */}
      {tab === "submissions" && (
        <Card className="p-4">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Select value={subStatus} onChange={(e) => { setSubStatus(e.target.value); setSubPage(1); }} className="!w-32 !py-1.5 !text-xs" aria-label="Filter by status">
              <option value="all">All</option>
              <option value="new">New</option>
              <option value="read">Read</option>
              <option value="replied">Replied</option>
              <option value="spam">Spam</option>
              <option value="archived">Archived</option>
            </Select>
            <Input
              value={subSearch}
              onChange={(e) => setSubSearch(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { setSubPage(1); loadSubmissions(); } }}
              placeholder="Search submissions…"
              className="!w-56 !py-1.5 !text-xs"
              aria-label="Search submissions"
            />
            <Button className="!px-2.5 !py-1.5 text-xs" onClick={() => { setSubPage(1); loadSubmissions(); }}>
              Search
            </Button>
            <div className="ml-auto flex gap-1.5">
              {selectedSubs.size > 0 && (
                <>
                  <Button className="!px-2.5 !py-1.5 text-xs" disabled={subBusy} onClick={() => runBulk("status", "read")}>Mark read</Button>
                  <Button className="!px-2.5 !py-1.5 text-xs" disabled={subBusy} onClick={() => runBulk("status", "spam")}>Mark spam</Button>
                  <Button className="!px-2.5 !py-1.5 text-xs" disabled={subBusy} onClick={() => runBulk("status", "archived")}>Archive</Button>
                  <Button className="!px-2.5 !py-1.5 text-xs !text-red-600 dark:!text-red-400" disabled={subBusy} onClick={() => setBulkAction("delete")}>Delete</Button>
                </>
              )}
              <Button className="!px-2.5 !py-1.5 text-xs" loading={subBusy} onClick={exportCsv}>
                Export CSV
              </Button>
            </div>
          </div>

          {submissions === null ? (
            <Skeleton className="h-40" />
          ) : submissions.length === 0 ? (
            <p className="rounded-lg border border-dashed border-[rgb(var(--border))] px-3 py-8 text-center text-xs text-[rgb(var(--text-muted))]">
              No submissions{subStatus !== "all" ? ` with status "${subStatus}"` : ""} yet. Publish the form and insert it into a page to
              start collecting.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[rgb(var(--border))] text-left text-[10px] uppercase tracking-wider text-[rgb(var(--text-muted))]">
                    <th className="px-2 py-2">
                      <input
                        type="checkbox"
                        aria-label="Select all on page"
                        checked={submissions.length > 0 && submissions.every((row) => selectedSubs.has(row.id))}
                        onChange={(e) => {
                          const next = new Set(selectedSubs);
                          for (const row of submissions) {
                            if (e.target.checked) next.add(row.id);
                            else next.delete(row.id);
                          }
                          setSelectedSubs(next);
                        }}
                      />
                    </th>
                    <th className="px-2 py-2">Received</th>
                    <th className="px-2 py-2">Status</th>
                    <th className="px-2 py-2">Data</th>
                    <th className="px-2 py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {submissions.map((row) => {
                    const summary = Object.entries(row.data ?? {})
                      .filter(([key]) => !key.startsWith("__"))
                      .slice(0, 3)
                      .map(([key, value]) => `${key}: ${String(value).slice(0, 40)}`)
                      .join(" · ");
                    return (
                      <tr key={row.id} className="border-b border-[rgb(var(--border))] last:border-0 hover:bg-[rgb(var(--surface-2))]">
                        <td className="px-2 py-2">
                          <input
                            type="checkbox"
                            aria-label={`Select submission ${row.id}`}
                            checked={selectedSubs.has(row.id)}
                            onChange={(e) => {
                              const next = new Set(selectedSubs);
                              if (e.target.checked) next.add(row.id);
                              else next.delete(row.id);
                              setSelectedSubs(next);
                            }}
                          />
                        </td>
                        <td className="whitespace-nowrap px-2 py-2 text-[rgb(var(--text-muted))]">{formatDateTime(row.createdAt)}</td>
                        <td className="px-2 py-2"><SubmissionBadge status={row.status} /></td>
                        <td className="max-w-md truncate px-2 py-2" title={summary}>{summary || "—"}</td>
                        <td className="px-2 py-2 text-right">
                          <Button className="!px-2 !py-1 text-[10px]" onClick={() => openSubmissionDetail(row.id)}>View</Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {subMeta && subMeta.totalPages > 1 && (
            <div className="mt-3 flex items-center justify-between text-xs text-[rgb(var(--text-muted))]">
              <span>Page {subMeta.page} of {subMeta.totalPages} · {subMeta.total} total</span>
              <span className="flex gap-1.5">
                <Button className="!px-2 !py-1 text-[10px]" disabled={subPage <= 1} onClick={() => setSubPage((p) => p - 1)}>← Prev</Button>
                <Button className="!px-2 !py-1 text-[10px]" disabled={subPage >= subMeta.totalPages} onClick={() => setSubPage((p) => p + 1)}>Next →</Button>
              </span>
            </div>
          )}
        </Card>
      )}

      {/* submission detail */}
      <Modal open={subDetail !== null} onClose={() => setSubDetail(null)} title={subDetail ? `Submission · ${formatDateTime(subDetail.createdAt)}` : ""}>
        {subDetail && (
          <div className="space-y-3 text-xs">
            <div className="flex items-center gap-2">
              <SubmissionBadge status={subDetail.status} />
              <span className="text-[rgb(var(--text-muted))]">spam score: {subDetail.spamScore}</span>
            </div>
            <div className="rounded-lg border border-[rgb(var(--border))] p-3">
              {Object.entries(subDetail.data ?? {}).map(([key, value]) => (
                <div key={key} className="flex justify-between gap-3 border-b border-[rgb(var(--border))] py-1.5 last:border-0">
                  <span className="font-mono text-[rgb(var(--text-muted))]">{key}</span>
                  <span className="max-w-[60%] truncate text-right" title={String(value)}>{String(value)}</span>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2 text-[rgb(var(--text-muted))]">
              <span>Referrer: {subDetail.referrer ?? "—"}</span>
              <span>IP hash: {subDetail.ipHashPrefix ?? "—"}…</span>
              <span className="col-span-2 truncate" title={subDetail.userAgent ?? ""}>UA: {subDetail.userAgent ?? "—"}</span>
              <span>Read at: {subDetail.readAt ? formatDateTime(subDetail.readAt) : "—"}</span>
            </div>
            <div className="flex flex-wrap gap-1.5 border-t border-[rgb(var(--border))] pt-3">
              {(["new", "read", "replied", "spam", "archived"] as const)
                .filter((status) => status !== subDetail.status)
                .map((status) => (
                  <Button key={status} className="!px-2 !py-1 text-[10px]" disabled={subBusy} onClick={() => setSubmissionStatus(subDetail, status)}>
                    Mark {status}
                  </Button>
                ))}
            </div>
          </div>
        )}
      </Modal>

      {/* bulk delete confirm */}
      <ConfirmDialog
        open={bulkAction === "delete"}
        onClose={() => setBulkAction(null)}
        onConfirm={() => runBulk("delete")}
        busy={subBusy}
        danger
        title="Delete submissions"
        message={`${selectedSubs.size} submission(s) will be permanently deleted. This cannot be undone.`}
        confirmLabel="Delete"
      />

      {/* preview */}
      <ComponentPreviewModal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title={`Preview — ${form.name}`}
        blocks={previewBlocks}
        tokens={tokens}
        forms={previewForms}
        loading={false}
      />

      <RevisionsDrawer open={revisionsOpen} onClose={() => setRevisionsOpen(false)} basePath={`/sites/${siteId}/forms/${formId}`} onRestored={load} />
    </div>
  );
}