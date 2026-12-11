#!/usr/bin/env node
/**
 * Verification suite for the visual form builder (P1-C1 / ADR-021):
 *  - form + field + settings validation (strict, named patterns only)
 *  - server-managed honeypot, optimistic locking, publish lifecycle
 *  - public submissions: published-only resolution, server-side validation,
 *    unknown-key stripping, honeypot spam marking, urlencoded no-JS fallback,
 *    per-(form,IP) rate limiting, hidden-field managed values
 *  - submissions management: filters, search, detail (hashed IP), statuses,
 *    bulk actions, CSV export with formula-injection guard
 *  - lifecycle: duplicate, archive/unarchive fallback, delete guards
 *  - revisions: snapshots, content omission, restore
 *  - permissions: editor drafts but cannot publish; cross-tenant denial
 *  - end-to-end render: form block → published page HTML (action, honeypot,
 *    field types, runtime script), ETag invalidation on form publish/archive,
 *    preview-mode rendering, unpublished refs render nothing
 *  - published-map shape/scoping
 *
 * Usage: node scripts/forms-check.mjs   (API on 4100, owner seed account)
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";

const base = process.env.YOURCMS_API_URL ?? "http://127.0.0.1:4100/api/v1";
const root = base.replace(/\/api\/v1$/, "");

// Dev seed editor credentials come from the gitignored API .env (never hardcode).
function seedEnv(name) {
  if (process.env[name]) return process.env[name];
  try {
    const envFile = readFileSync(join(process.cwd(), "apps/api/.env"), "utf8");
    const match = envFile.match(new RegExp(`^${name}=(.*)$`, "m"));
    return match ? match[1].trim() : "";
  } catch {
    return "";
  }
}

let passed = 0;
let failed = 0;
function ok(condition, label, detail = "") {
  if (condition) { passed += 1; console.log("PASS " + label + (detail ? ` - ${detail}` : "")); }
  else { failed += 1; console.log("FAIL " + label + (detail ? ` - ${detail}` : "")); process.exitCode = 1; }
}

async function call(path, { method = "GET", token, body } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json", ...(token ? { authorization: "Bearer " + token } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = { raw: text.slice(0, 300) }; }
  return { status: response.status, json, headers: response.headers };
}

async function rawSubmit(actionPath, body, headers) {
  const response = await fetch(root + actionPath, { method: "POST", headers, body, redirect: "manual" });
  const text = await response.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = { raw: text.slice(0, 200) }; }
  return { status: response.status, json, text, headers: response.headers };
}

for (let attempt = 0; attempt < 40; attempt += 1) {
  try { if ((await fetch(base + "/health")).ok) break; } catch { await new Promise((r) => setTimeout(r, 1000)); }
}

const stamp = Date.now().toString(36);

/* ------------------------------------------------------------- setup */

const login = await call("/auth/login", { method: "POST", body: { email: "owner@yourcms.local", password: "0wner!Passw0rd-2026" } });
ok(login.status === 200, "login");
const token = login.json.accessToken;
const orgId = login.json.organizationId;

const site = await call("/organizations/" + orgId + "/sites", { method: "POST", token, body: { name: "Forms Test " + stamp, slug: `forms-${stamp}` } });
ok(site.status === 201, "site created", site.json?.slug);
const siteId = site.json.id;

/* --------------------------------------- 1. form + field validation */

const contactFields = [
  { key: "name", type: "text", label: "Name", required: true, minLength: 2, maxLength: 80 },
  { key: "email", type: "email", label: "Email", required: true },
  { key: "topic", type: "select", label: "Topic", required: true, options: [{ label: "Sales", value: "sales" }, { label: "Support", value: "support" }] },
  { key: "message", type: "textarea", label: "Message", required: true, minLength: 5, maxLength: 2000 },
  { key: "consent", type: "consent", label: "Consent", required: true, consentLabel: "I agree to be contacted." },
];
const contactSettings = { successMessage: "Thanks — we reply within a day.", submitLabel: "Send it", redirectUrl: "/thanks", notifications: { enabled: false } };

const formA = await call(`/sites/${siteId}/forms`, { method: "POST", token, body: { name: `Check A ${stamp}`, fields: contactFields, settings: contactSettings } });
ok(formA.status === 201 && formA.json?.status === "draft", "form created as draft", `dv${formA.json?.draftVersion} fields=${formA.json?.fieldCount}`);
const formAId = formA.json?.id;
ok(formA.json?.publicKey === null, "draft detail hides publicKey");
ok(typeof formA.json?.settings?.honeypotField === "string" && formA.json.settings.honeypotField.startsWith("yc_hp_"), "honeypot generated server-side", formA.json?.settings?.honeypotField?.slice(0, 12));

const badCases = [
  ["unsupported type", { name: "Bad Type", fields: [{ key: "x1", type: "string", label: "X" }] }, "INVALID_FIELDS"],
  ["duplicate key", { name: "Dup Key", fields: [{ key: "x1", type: "text", label: "A" }, { key: "x1", type: "text", label: "B" }] }, "INVALID_FIELDS"],
  ["bad key pattern", { name: "Bad Key", fields: [{ key: "1x", type: "text", label: "A" }] }, "INVALID_FIELDS"],
  ["select without options", { name: "No Opts", fields: [{ key: "s1", type: "select", label: "S" }] }, "INVALID_FIELDS"],
  ["options on text", { name: "Opts Text", fields: [{ key: "t1", type: "text", label: "T", options: [{ label: "a", value: "a" }] }] }, "INVALID_FIELDS"],
  ["custom regex pattern", { name: "Regex", fields: [{ key: "p1", type: "text", label: "P", pattern: "^(a+)+$" }] }, "INVALID_FIELDS"],
  ["absolute redirect", { name: "Redirect", fields: [{ key: "r1", type: "text", label: "R" }], settings: { redirectUrl: "https://evil.example/x" } }, "INVALID_SETTINGS"],
  ["script redirect", { name: "Js Redirect", fields: [{ key: "r2", type: "text", label: "R" }], settings: { redirectUrl: "javascript:alert(1)" } }, "INVALID_SETTINGS"],
  ["bad notify email", { name: "Notify", fields: [{ key: "n1", type: "text", label: "N" }], settings: { notifications: { enabled: true, email: "not-an-email" } } }, "INVALID_SETTINGS"],
];
for (const [label, body, code] of badCases) {
  const res = await call(`/sites/${siteId}/forms`, { method: "POST", token, body });
  ok(res.status === 400 && res.json?.error?.code === code, `rejects ${label}`, `${res.status} ${res.json?.error?.code ?? ""}`);
}

// Honeypot is server-managed: a client-supplied value never sticks.
const hpTry = await call(`/sites/${siteId}/forms/${formAId}`, {
  method: "PATCH", token,
  body: { settings: { ...contactSettings, honeypotField: "evil_hp" }, expectedVersion: formA.json.draftVersion },
});
ok(hpTry.status === 200 && hpTry.json?.settings?.honeypotField?.startsWith("yc_hp_"), "client honeypot ignored (server-managed)", hpTry.json?.settings?.honeypotField?.slice(0, 12));

const stale = await call(`/sites/${siteId}/forms/${formAId}`, { method: "PATCH", token, body: { name: "Stale", expectedVersion: 1 } });
ok(stale.status === 409 && stale.json?.error?.code === "VERSION_CONFLICT", "stale draft write rejected 409");

/* ------------------------------------------------------ 2. publish */

const emptyForm = await call(`/sites/${siteId}/forms`, { method: "POST", token, body: { name: "Empty Form", fields: [] } });
const emptyPublish = await call(`/sites/${siteId}/forms/${emptyForm.json.id}/publish`, { method: "POST", token, body: {} });
ok(emptyPublish.status === 400 && emptyPublish.json?.error?.code === "FORM_EMPTY", "publishing an empty form rejected 400");

const pubA = await call(`/sites/${siteId}/forms/${formAId}/publish`, { method: "POST", token, body: { expectedVersion: hpTry.json.draftVersion } });
ok((pubA.status === 200 || pubA.status === 201) && pubA.json?.status === "published" && pubA.json?.publishedVersion === 1, "form published", `pv${pubA.json?.publishedVersion} status ${pubA.status}`);
ok(typeof pubA.json?.publicKey === "string" && pubA.json.publicKey.length >= 16, "publicKey issued on publish");
ok(Array.isArray(pubA.json?.publishedFields) && pubA.json.publishedFields.length === 5, "publishedFields snapshotted");
const keyA = pubA.json.publicKey;

/* --------------------------------------- 3. public submissions */

const submitPath = (key) => `/api/v1/public/forms/${key}/submit`;
const jsonHeaders = { "content-type": "application/json", accept: "application/json" };
const validData = { name: "Grace", email: "grace@example.com", topic: "sales", message: "Hello there, this is a forms check message.", consent: true };

const good = await rawSubmit(submitPath(keyA), JSON.stringify({ data: validData }), jsonHeaders);
ok(good.status === 200 && good.json?.ok === true, "valid JSON submission accepted");
ok(good.json?.successMessage === "Thanks — we reply within a day.", "success message returned");
ok(good.json?.redirect === "/thanks", "safe redirect returned in JSON");

const badSubmissions = [
  ["missing required", { ...validData, name: "" }, "name"],
  ["invalid email", { ...validData, email: "not-an-email" }, "email"],
  ["select not in options", { ...validData, topic: "marketing" }, "topic"],
  ["min length", { ...validData, message: "hi" }, "message"],
  ["consent unchecked", { ...validData, consent: false }, "consent"],
];
for (const [label, data, key] of badSubmissions) {
  const res = await rawSubmit(submitPath(keyA), JSON.stringify({ data }), jsonHeaders);
  const errors = res.json?.error?.details?.errors ?? [];
  ok(res.status === 400 && res.json?.error?.code === "VALIDATION_FAILED" && errors.some((e) => e.key === key), `rejects ${label}`, `${res.status} ${errors.length} errors`);
}

// Unknown keys are stripped; honeypot trip stores spam silently.
const withHack = await rawSubmit(submitPath(keyA), JSON.stringify({ data: { ...validData, hack: "pwn" } }), jsonHeaders);
ok(withHack.status === 200, "submission with unknown keys accepted");
const trap = await rawSubmit(submitPath(keyA), JSON.stringify({ data: { ...validData, [formA.json.settings.honeypotField]: "http://spam.example" } }), jsonHeaders);
ok(trap.status === 200 && trap.json?.ok === true, "honeypot submission answers success (bot learns nothing)");

// No-JS urlencoded fallback: 303 to the safe relative redirect.
const formBody = new URLSearchParams({ name: "NoJS", email: "nojs@example.com", topic: "support", message: "Urlencoded fallback submission works.", consent: "true" }).toString();
const fb = await rawSubmit(submitPath(keyA), formBody, { "content-type": "application/x-www-form-urlencoded" });
ok(fb.status === 303 && fb.headers.get("location") === "/thanks", "urlencoded fallback redirects 303", `location ${fb.headers.get("location")}`);

// No redirect configured → thank-you HTML page.
const formD = await call(`/sites/${siteId}/forms`, { method: "POST", token, body: { name: `No Redirect ${stamp}`, fields: [{ key: "dmail", type: "email", label: "Email", required: true }] } });
await call(`/sites/${siteId}/forms/${formD.json.id}/publish`, { method: "POST", token, body: {} });
const detailD = await call(`/sites/${siteId}/forms/${formD.json.id}`, { token });
const fb2 = await rawSubmit(submitPath(detailD.json.publicKey), new URLSearchParams({ dmail: "nojs2@example.com" }).toString(), { "content-type": "application/x-www-form-urlencoded" });
ok(fb2.status === 200 && fb2.text.includes("Thank you"), "no-redirect fallback renders thank-you page");

// Cross-tenant / unknown publicKey never resolves.
const outsiderReg = await call("/auth/register", { method: "POST", body: { email: `forms-${stamp}@example.com`, name: "Forms Outsider", password: "Str0ng!Passw0rd-2026" } });
ok(outsiderReg.status === 201, "outsider registered");
if (outsiderReg.json?.accessToken) {
  const denied = await call(`/sites/${siteId}/forms`, { token: outsiderReg.json.accessToken });
  ok(denied.status === 403 || denied.status === 404, "cross-tenant form list denied", `status ${denied.status}`);
}
const unknownKey = await rawSubmit(submitPath("definitely-not-a-real-key00000"), JSON.stringify({ data: {} }), jsonHeaders);
ok(unknownKey.status === 404, "unknown publicKey → 404");

/* --------------------------------------- 4. submissions management */

const listA = await call(`/sites/${siteId}/forms/${formAId}/submissions?pageSize=50`, { token });
ok(listA.status === 200 && listA.json?.meta?.total === 4, "submissions recorded so far (valid + hack + spam + nojs)", `total ${listA.json?.meta?.total}`);

// Formula-injection submission (counts as attempt #10 on form A's rate window).
const formula = await rawSubmit(submitPath(keyA), JSON.stringify({ data: { ...validData, name: "=CMD()", message: "Hello, world — with a comma." } }), jsonHeaders);
ok(formula.status === 200, "formula-injection submission accepted");

const listA2 = await call(`/sites/${siteId}/forms/${formAId}/submissions?pageSize=50`, { token });
ok(listA2.json?.meta?.total === 5, "five submissions recorded after formula test", `total ${listA2.json?.meta?.total}`);
const spamOnly = await call(`/sites/${siteId}/forms/${formAId}/submissions?status=spam`, { token });
ok(spamOnly.json?.meta?.total === 1 && spamOnly.json?.items?.[0]?.status === "spam", "spam filter works");
const searchRes = await call(`/sites/${siteId}/forms/${formAId}/submissions?search=Grace`, { token });
ok(searchRes.json?.meta?.total >= 1, "search within data works", `${searchRes.json?.meta?.total} hits`);

const firstSub = listA2.json.items.find((item) => item.status === "new");
const detailSub = await call(`/sites/${siteId}/forms/${formAId}/submissions/${firstSub.id}`, { token });
ok(detailSub.status === 200, "submission detail loads");
ok(typeof detailSub.json?.ipHashPrefix === "string" && detailSub.json.ipHashPrefix.length === 12, "IP stored hashed (prefix only)");
ok(!("ipHash" in detailSub.json), "raw IP hash absent from payload");
ok(Object.keys(detailSub.json?.data ?? {}).every((key) => !key.startsWith("yc_hp_")), "honeypot key not stored in data");

const marked = await call(`/sites/${siteId}/forms/${formAId}/submissions/${firstSub.id}`, { method: "PATCH", token, body: { status: "read" } });
ok(marked.status === 200 && marked.json?.status === "read", "status update works");

const bulkIds = listA2.json.items.filter((item) => item.status === "new").slice(0, 2).map((item) => item.id);
if (bulkIds.length > 0) {
  const bulk = await call(`/sites/${siteId}/forms/${formAId}/submissions/bulk`, { method: "POST", token, body: { ids: bulkIds, action: "status", status: "replied" } });
  ok((bulk.status === 200 || bulk.status === 201) && bulk.json?.updated === bulkIds.length, "bulk status update", `${bulk.status} updated=${bulk.json?.updated}`);
}

const csv = await call(`/sites/${siteId}/forms/${formAId}/submissions.csv`, { token });
const csvText = typeof csv.json === "string" ? csv.json : csv.json?.raw ?? "";
ok(csv.status === 200 && csvText.startsWith("Received,Status,name,email,topic,message,consent"), "CSV header correct", csvText.split("\r\n")[0]?.slice(0, 60));
ok(csvText.includes("'=CMD()"), "CSV formula-injection guard prefixes =cells");
ok(csvText.includes('"Hello, world — with a comma."'), "CSV RFC4180 quoting for commas");
ok(!csvText.includes("ipHash") && !csvText.includes("yc_hp_"), "CSV excludes private/honeypot columns");

/* --------------------------------------- 5. lifecycle */

const dup = await call(`/sites/${siteId}/forms/${formAId}/duplicate`, { method: "POST", token, body: {} });
ok(dup.status === 201 && dup.json?.status === "draft" && dup.json?.name?.includes("(copy)"), "duplicate creates draft copy");
const dupDelete = await call(`/sites/${siteId}/forms/${dup.json.id}`, { method: "DELETE", token });
ok(dupDelete.status === 200, "unused duplicate deletes cleanly");

// Form C: archive blocks submissions + disables render; unarchive restores.
const formC = await call(`/sites/${siteId}/forms`, { method: "POST", token, body: { name: `Archive C ${stamp}`, fields: [{ key: "cmail", type: "email", label: "Email", required: true }] } });
await call(`/sites/${siteId}/forms/${formC.json.id}/publish`, { method: "POST", token, body: {} });
const keyC = (await call(`/sites/${siteId}/forms/${formC.json.id}`, { token })).json.publicKey;
const cBefore = await rawSubmit(submitPath(keyC), JSON.stringify({ data: { cmail: "c@example.com" } }), jsonHeaders);
ok(cBefore.status === 200, "published form accepts submissions");
await call(`/sites/${siteId}/forms/${formC.json.id}/archive`, { method: "POST", token, body: {} });
const cAfter = await rawSubmit(submitPath(keyC), JSON.stringify({ data: { cmail: "c2@example.com" } }), jsonHeaders);
ok(cAfter.status === 404, "archived form submissions 404");
const cDeleteBlocked = await call(`/sites/${siteId}/forms/${formC.json.id}`, { method: "DELETE", token });
ok(cDeleteBlocked.status === 409 && cDeleteBlocked.json?.error?.code === "FORM_IN_USE", "delete blocked while submissions exist");
await call(`/sites/${siteId}/forms/${formC.json.id}/unarchive`, { method: "POST", token, body: {} });
const cRestored = await rawSubmit(submitPath(keyC), JSON.stringify({ data: { cmail: "c3@example.com" } }), jsonHeaders);
ok(cRestored.status === 200, "unarchive restores submission flow");

// Form G: page-reference delete guard.
const formG = await call(`/sites/${siteId}/forms`, { method: "POST", token, body: { name: `Ref Guard G ${stamp}`, fields: [{ key: "g1", type: "text", label: "G" }] } });
await call(`/sites/${siteId}/forms/${formG.json.id}/publish`, { method: "POST", token, body: {} });
const pageP = await call(`/sites/${siteId}/pages`, { method: "POST", token, body: { title: "Ref Page", slug: `/ref-page-${stamp}` } });
const pagePD = await call(`/sites/${siteId}/pages/${pageP.json.id}`, { token });
await call(`/sites/${siteId}/pages/${pageP.json.id}`, {
  method: "PATCH", token,
  body: { content: { schemaVersion: 1, pageId: pageP.json.id, settings: pagePD.json.content.settings, blocks: [{ id: "refblk0000001", type: "form", version: 1, props: { formId: formG.json.id } }] }, expectedVersion: pagePD.json.version },
});
const gDeleteBlocked = await call(`/sites/${siteId}/forms/${formG.json.id}`, { method: "DELETE", token });
ok(gDeleteBlocked.status === 409 && (gDeleteBlocked.json?.error?.details?.references?.length ?? 0) > 0, "delete blocked while page references form");
// Drop the reference by editing the page (deleting it would trip the
// homepage-protection guard — this page is the site's first page).
const pagePFresh = await call(`/sites/${siteId}/pages/${pageP.json.id}`, { token });
const pageUnref = await call(`/sites/${siteId}/pages/${pageP.json.id}`, {
  method: "PATCH", token,
  body: { content: { schemaVersion: 1, pageId: pageP.json.id, settings: pagePFresh.json.content.settings, blocks: [{ id: "refpagehead01", type: "heading", version: 1, props: { text: "Unreferenced", level: 2, align: "left", size: "lg", tone: "default", weight: "bold", balance: false, gradient: false, underlineAccent: false } }] }, expectedVersion: pagePFresh.json.version },
});
ok(pageUnref.status === 200, "reference removed from page", `status ${pageUnref.status}`);
const gDelete = await call(`/sites/${siteId}/forms/${formG.json.id}`, { method: "DELETE", token });
ok(gDelete.status === 200, "delete succeeds after references removed", `status ${gDelete.status} ${JSON.stringify(gDelete.json?.error ?? gDelete.json).slice(0, 160)}`);

/* --------------------------------------- 6. revisions */

const revs = await call(`/sites/${siteId}/forms/${formAId}/revisions`, { token });
ok(revs.status === 200 && revs.json?.items?.length >= 3, "revision history recorded", revs.json?.items?.map((r) => r.changeKind).join(","));
ok(revs.json.items.every((r) => r.content === undefined), "revision list omits content");
const firstRev = revs.json.items[revs.json.items.length - 1];
const revDetail = await call(`/sites/${siteId}/forms/${formAId}/revisions/${firstRev.id}`, { token });
ok(Array.isArray(revDetail.json?.content?.fields), "revision detail carries content");
const restored = await call(`/sites/${siteId}/forms/${formAId}/revisions/${firstRev.id}/restore`, { method: "POST", token, body: {} });
ok((restored.status === 200 || restored.status === 201) && restored.json?.draftVersion > hpTry.json.draftVersion, "restore bumps draft version", `status ${restored.status} dv ${restored.json?.draftVersion} vs ${hpTry.json?.draftVersion}`);
ok(restored.json?.fields?.length === 5 && restored.json?.fields?.[0]?.key === "name", "restored draft keeps original fields");

/* --------------------------------------- 7. permissions */

const editorEmail = seedEnv("SEED_EDITOR_EMAIL");
const editorPassword = seedEnv("SEED_EDITOR_PASSWORD");
if (editorEmail && editorPassword) {
  const editorLogin = await call("/auth/login", { method: "POST", body: { email: editorEmail, password: editorPassword } });
  if (editorLogin.status === 200) {
    const editorToken = editorLogin.json.accessToken;
    const editorCreate = await call(`/sites/${siteId}/forms`, { method: "POST", token: editorToken, body: { name: `Editor Form ${stamp}`, fields: [{ key: "e1", type: "text", label: "E" }] } });
    ok(editorCreate.status === 201, "editor can create forms (form:write)");
    const editorPublish = await call(`/sites/${siteId}/forms/${editorCreate.json.id}/publish`, { method: "POST", token: editorToken, body: {} });
    ok(editorPublish.status === 403, "editor cannot publish forms (page:publish)", `status ${editorPublish.status}`);
  } else {
    ok(false, "editor login for permission checks");
  }
} else {
  console.log("SKIP editor permission checks (SEED_EDITOR_* not configured)");
}

/* --------------------------------------- 7b. rate limiting */

const formF = await call(`/sites/${siteId}/forms`, { method: "POST", token, body: { name: `Rate F ${stamp}`, fields: [{ key: "fmail", type: "email", label: "Email", required: true }] } });
await call(`/sites/${siteId}/forms/${formF.json.id}/publish`, { method: "POST", token, body: {} });
const keyF = (await call(`/sites/${siteId}/forms/${formF.json.id}`, { token })).json.publicKey;
let rateOk = true;
let retryAfterSeen = "";
for (let i = 0; i < 11; i += 1) {
  const res = await rawSubmit(submitPath(keyF), JSON.stringify({ data: { fmail: `user${i}@example.com` } }), jsonHeaders);
  if (i < 10 && res.status !== 200) rateOk = false;
  if (i === 10) {
    ok(res.status === 429 && res.json?.error?.code === "RATE_LIMITED", "11th submission in window rate-limited 429", `status ${res.status}`);
    retryAfterSeen = res.headers.get("retry-after") ?? "";
  }
}
ok(rateOk, "first 10 submissions in the window allowed");
ok(Boolean(retryAfterSeen), "429 carries Retry-After", retryAfterSeen);

/* --------------------------------------- 8. end-to-end render */

const formE = await call(`/sites/${siteId}/forms`, {
  method: "POST", token,
  body: {
    name: `E2E E ${stamp}`,
    fields: [
      { key: "fname", type: "text", label: "Full name", required: true },
      { key: "femail", type: "email", label: "Email", required: true },
      { key: "ftel", type: "phone", label: "Phone" },
      { key: "fdate", type: "date", label: "Date" },
      { key: "fhidden", type: "hidden", label: "Source", hiddenValue: "landing-page" },
    ],
    settings: { successMessage: "E2E received", submitLabel: "Go", redirectUrl: "/e2e-thanks" },
  },
});
const formEId = formE.json.id;
await call(`/sites/${siteId}/forms/${formEId}/publish`, { method: "POST", token, body: {} });
const keyE = (await call(`/sites/${siteId}/forms/${formEId}`, { token })).json.publicKey;

const pageE = await call(`/sites/${siteId}/pages`, { method: "POST", token, body: { title: "E2E Form Page", slug: `/e2e-form-${stamp}` } });
const pageEId = pageE.json.id;
const pageED = await call(`/sites/${siteId}/pages/${pageEId}`, { token });
await call(`/sites/${siteId}/pages/${pageEId}`, {
  method: "PATCH", token,
  body: {
    content: {
      schemaVersion: 1, pageId: pageEId, settings: pageED.json.content.settings,
      blocks: [
        { id: "e2ehead00001", type: "heading", version: 1, props: { text: "Contact us", level: 1, align: "left", size: "xl", tone: "default", weight: "bold", balance: false, gradient: false, underlineAccent: false } },
        { id: "e2eform00001", type: "form", version: 1, props: { formId: formEId, layout: "two-column", showLabels: true } },
      ],
    },
    expectedVersion: pageED.json.version,
  },
});
await call(`/sites/${siteId}/pages/${pageEId}/publish`, { method: "POST", token, body: {} });

const pageUrl = `/s/${site.json.slug}/e2e-form-${stamp}`;
const pageRes = await fetch(root + pageUrl);
const pageHtml = await pageRes.text();
ok(pageRes.status === 200, "E2E page renders");
ok(pageHtml.includes(`action="/api/v1/public/forms/${keyE}/submit"`), "form action URL baked in");
ok(pageHtml.includes('data-yc-form-runtime="true"'), "runtime hook attribute");
ok(pageHtml.includes("/form-runtime.js"), "trusted form runtime injected");
ok(/name="yc_hp_[a-f0-9]+"/.test(pageHtml), "honeypot input rendered");
ok(pageHtml.includes('type="tel"') && pageHtml.includes('type="date"'), "extended field types rendered");
ok(pageHtml.includes('value="landing-page"'), "hidden managed value rendered");
ok(pageHtml.includes("repeat(2"), "two-column layout");
ok(pageHtml.includes("E2E received"), "success message rendered");
ok(pageHtml.includes("I agree") === false, "no consent field in E (sanity)");

const eSubmit = await rawSubmit(submitPath(keyE), JSON.stringify({ data: { fname: "E2E User", femail: "e2e@example.com", ftel: "+1 555 0199", fdate: "2026-12-25" } }), jsonHeaders);
ok(eSubmit.status === 200, "submission through rendered action");
const eSubList = await call(`/sites/${siteId}/forms/${formEId}/submissions`, { token });
const eSubDetail = await call(`/sites/${siteId}/forms/${formEId}/submissions/${eSubList.json.items[0].id}`, { token });
ok(eSubDetail.json?.data?.fhidden === "landing-page", "hidden field falls back to managed value");

// ETag invalidation: form publish + archive both change the page ETag.
const etag1 = pageRes.headers.get("etag");
const eDetail = await call(`/sites/${siteId}/forms/${formEId}`, { token });
await call(`/sites/${siteId}/forms/${formEId}`, {
  method: "PATCH", token,
  body: { settings: { successMessage: "E2E v2", submitLabel: "Go", redirectUrl: "/e2e-thanks" }, expectedVersion: eDetail.json.draftVersion },
});
await call(`/sites/${siteId}/forms/${formEId}/publish`, { method: "POST", token, body: {} });
const pageRes2 = await fetch(root + pageUrl);
const etag2 = pageRes2.headers.get("etag");
ok(Boolean(etag1) && etag2 !== etag1, "form publish invalidates page ETag");
ok((await pageRes2.text()).includes("E2E v2"), "republished form content live");

await call(`/sites/${siteId}/forms/${formEId}/archive`, { method: "POST", token, body: {} });
const pageRes3 = await fetch(root + pageUrl);
const pageHtml3 = await pageRes3.text();
ok(pageRes3.headers.get("etag") !== etag2, "form archive invalidates page ETag");
ok(pageHtml3.includes("no longer accepting submissions"), "archived form shows fallback notice");
ok(!pageHtml3.includes(`action="/api/v1/public/forms/${keyE}/submit"`), "archived form drops action URL");
await call(`/sites/${siteId}/forms/${formEId}/unarchive`, { method: "POST", token, body: {} });
const pageRes4 = await fetch(root + pageUrl);
ok(pageRes4.headers.get("etag") !== pageRes3.headers.get("etag") && (await pageRes4.text()).includes("E2E v2"), "unarchive restores live form");

// Preview links render forms in preview mode (never real submissions).
const previewLink = await call(`/sites/${siteId}/pages/${pageEId}/preview-link`, { method: "POST", token, body: { expiresInMinutes: 30 } });
ok(previewLink.status === 201, "preview link created");
if (previewLink.json?.url) {
  const previewHtml = await (await fetch(previewLink.json.url)).text();
  ok(previewHtml.includes('data-yc-form-preview="true"'), "preview form is preview-mode");
  ok(!previewHtml.includes(`action="/api/v1/public/forms/${keyE}/submit"`), "preview form has no live action");
}

// Unpublished form reference renders nothing publicly.
const formU = await call(`/sites/${siteId}/forms`, { method: "POST", token, body: { name: `Draft U ${stamp}`, fields: [{ key: "u1", type: "text", label: "U" }] } });
const pageQ = await call(`/sites/${siteId}/pages`, { method: "POST", token, body: { title: "Unpublished Ref", slug: `/draft-ref-${stamp}` } });
const pageQD = await call(`/sites/${siteId}/pages/${pageQ.json.id}`, { token });
await call(`/sites/${siteId}/pages/${pageQ.json.id}`, {
  method: "PATCH", token,
  body: { content: { schemaVersion: 1, pageId: pageQ.json.id, settings: pageQD.json.content.settings, blocks: [{ id: "draftrefblk01", type: "form", version: 1, props: { formId: formU.json.id } }] }, expectedVersion: pageQD.json.version },
});
await call(`/sites/${siteId}/pages/${pageQ.json.id}/publish`, { method: "POST", token, body: {} });
const qHtml = await (await fetch(`${root}/s/${site.json.slug}/draft-ref-${stamp}`)).text();
ok(!qHtml.includes("<form"), "unpublished form reference renders no form publicly");

/* --------------------------------------- 9. published-map */

const map = await call(`/sites/${siteId}/forms/published-map`, { token });
ok(map.status === 200, "published-map served");
ok(Boolean(map.json?.[formEId]) && map.json[formEId].publicKey === keyE && map.json[formEId].disabled === false, "map carries live published form");
ok(Boolean(map.json?.[formAId]), "map carries form A");
ok(!map.json?.[formU.json.id], "map excludes drafts");
ok(map.json?.[formEId]?.fields?.length === 5 && typeof map.json?.[formEId]?.settings === "object", "map entry shape (fields + settings)");

console.log(`\nFORMS ${failed === 0 ? "OK" : "FAILED"} (${passed} passed, ${failed} failed)`);
process.exit(failed === 0 ? 0 : 1);