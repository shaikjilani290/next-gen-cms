import { readFileSync, existsSync } from "node:fs";

const base = process.env.YOURCMS_API_URL ?? "http://127.0.0.1:4100/api/v1";

async function call(path, { method = "GET", token, body, form } = {}) {
  const headers = token ? { authorization: `Bearer ${token}` } : {};
  const response = await fetch(`${base}${path}`, {
    method,
    headers: form ? headers : { "content-type": "application/json", ...headers },
    body: form ? form : body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { status: response.status, json };
}

function ok(condition, label, detail = "") {
  console.log(`${condition ? "PASS" : "FAIL"} ${label}${detail ? ` - ${detail}` : ""}`);
  if (!condition) process.exitCode = 1;
}

for (let attempt = 0; attempt < 40; attempt += 1) {
  try {
    if ((await fetch(`${base}/health`)).ok) break;
  } catch {
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}

const login = await call("/auth/login", {
  method: "POST",
  body: { email: "owner@yourcms.local", password: "0wner!Passw0rd-2026" },
});
ok(login.status === 200, "login");
const token = login.json.accessToken;
const sites = await call(`/organizations/${login.json.organizationId}/sites`, { token });
const site = sites.json.items.find((s) => s.slug === "studio") ?? sites.json.items[0];

// A tiny valid PNG (1x1 transparent) so sharp can read real dimensions.
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const form = new FormData();
form.append("file", new Blob([png], { type: "image/png" }), "pixel.png");
form.append("altText", "A single transparent pixel");

const upload = await call(`/sites/${site.id}/media/upload`, { method: "POST", token, form });
ok(upload.status === 201, "upload png", `${upload.status} ${JSON.stringify(upload.json).slice(0, 300)}`);
ok(upload.json.width === 1 && upload.json.height === 1, "dimensions read by sharp", `${upload.json?.width}x${upload.json?.height}`);
const fileId = upload.json.id;

const list = await call(`/sites/${site.id}/media`, { token });
ok(list.status === 200 && list.json.items.some((item) => item.id === fileId), "file appears in the library");
ok(list.json.usage.usedBytes >= png.length, "usage accounted", `${list.json?.usage?.usedBytes}B`);

const patched = await call(`/sites/${site.id}/media/${fileId}`, { method: "PATCH", token, body: { altText: "Updated alt" } });
ok(patched.status === 200 && patched.json.altText === "Updated alt", "alt text updated");

const folder = await call(`/sites/${site.id}/media/folders`, { method: "POST", token, body: { name: "Brand" } });
ok(folder.status === 201, "folder created", folder.json?.name);

const moved = await call(`/sites/${site.id}/media/${fileId}`, { method: "PATCH", token, body: { folderId: folder.json.id } });
ok(moved.status === 200 && moved.json.folderId === folder.json.id, "file moved into folder");

const raw = await fetch(`${base}/sites/${site.id}/media/${fileId}/raw`, { headers: { authorization: `Bearer ${token}` } });
const bytes = Buffer.from(await raw.arrayBuffer());
ok(raw.status === 200 && bytes.length === png.length, "raw download matches upload", `${bytes.length}B`);

const badForm = new FormData();
badForm.append("file", new Blob([Buffer.from("<html></html>")], { type: "text/html" }), "evil.html");
const bad = await call(`/sites/${site.id}/media/upload`, { method: "POST", token, form: badForm });
ok(bad.status === 400 && bad.json.error?.code === "UNSUPPORTED_FILE", "html upload rejected", String(bad.status));

const traversalForm = new FormData();
traversalForm.append("file", new Blob([png], { type: "image/png" }), "../../etc/passwd.png");
const traversal = await call(`/sites/${site.id}/media/upload`, { method: "POST", token, form: traversalForm });
ok(traversal.status === 201 && !traversal.json.url.includes(".."), "client filename cannot escape storage root");
ok(traversal.json.fileName === undefined || !traversal.json.fileName.includes(".."), "stored name is sanitised");
const traversalDelete = await call(`/sites/${site.id}/media/${traversal.json.id}`, { method: "DELETE", token });
ok(traversalDelete.status === 204, "traversal upload cleaned up", `${traversalDelete.status} ${JSON.stringify(traversalDelete.json).slice(0, 160)}`);

await call(`/sites/${site.id}/media/folders/${folder.json.id}`, { method: "DELETE", token });
const removed = await call(`/sites/${site.id}/media/${fileId}`, { method: "DELETE", token });
ok(removed.status === 204, "file deleted", String(removed.status));
const gone = await call(`/sites/${site.id}/media/${fileId}`, { token });
ok(gone.status === 404, "deleted file is gone", String(gone.status));

console.log(process.exitCode ? "MEDIA FAILED" : "MEDIA OK");
