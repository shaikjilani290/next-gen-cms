import { escapeHtml, safeHref, type RenderContext, type ResolvedCollectionEntry } from "./html";
import { blockShell, bool, num, pick, props, str, type BlockRenderer } from "./blocks-layout";

/**
 * Dynamic collection blocks (ADR-022). Both renderers resolve PUBLISHED entry
 * data from the injected `collections` context — drafts never reach public
 * output. Builder mode is signalled by the presence of `collectionNames`
 * (the public render path never passes it): unresolved bindings then show an
 * actionable dashed placeholder instead of vanishing silently.
 */

const COLLECTION_CSS =
  ".yc-collection-grid{display:grid;gap:1.25rem;}" +
  ".yc-cols-2{grid-template-columns:repeat(2,minmax(0,1fr));}" +
  ".yc-cols-3{grid-template-columns:repeat(3,minmax(0,1fr));}" +
  ".yc-cols-4{grid-template-columns:repeat(4,minmax(0,1fr));}" +
  ".yc-collection-masonry{columns:3;column-gap:1.25rem;}" +
  ".yc-collection-masonry>.yc-collection-card{break-inside:avoid;margin-bottom:1.25rem;}" +
  ".yc-collection-list-layout{display:flex;flex-direction:column;gap:1rem;}" +
  ".yc-collection-rows{display:flex;flex-direction:column;gap:1rem;}" +
  ".yc-collection-card{display:flex;flex-direction:column;gap:.6rem;border:1px solid var(--color-border,#e2e8f0);border-radius:var(--radius-lg,12px);overflow:hidden;background:var(--color-card,#fff);}" +
  ".yc-collection-rows .yc-collection-card{flex-direction:row;align-items:stretch;}" +
  ".yc-collection-rows .yc-collection-card img{width:12rem;max-width:35%;object-fit:cover;}" +
  ".yc-collection-card-body{display:flex;flex-direction:column;gap:.4rem;padding:.9rem 1rem 1.1rem;flex:1;}" +
  ".yc-collection-card img{width:100%;aspect-ratio:16/10;object-fit:cover;display:block;}" +
  ".yc-collection-card h3{margin:0;font-size:1.05rem;line-height:1.3;}" +
  ".yc-collection-card a{color:inherit;text-decoration:none;}" +
  ".yc-collection-card a:hover h3{text-decoration:underline;}" +
  ".yc-collection-excerpt{margin:0;font-size:.85rem;color:var(--color-muted-foreground,#64748b);}" +
  ".yc-collection-date{font-size:.75rem;color:var(--color-muted-foreground,#64748b);}" +
  ".yc-collection-empty{margin:0;padding:1.5rem;border:1.5px dashed var(--color-border,#cbd5e1);border-radius:var(--radius,8px);text-align:center;font-size:.85rem;color:var(--color-muted-foreground,#64748b);}" +
  ".yc-collection-placeholder{border:1.5px dashed rgb(148 163 184 / 0.9);border-radius:8px;padding:1.2rem;text-align:center;font-size:.85rem;color:rgb(100 116 139);background:rgb(148 163 184 / 0.08);}" +
  ".yc-collection-entry{display:flex;flex-direction:column;gap:1rem;}" +
  ".yc-entry-align-center{align-items:center;text-align:center;}" +
  ".yc-collection-back{font-size:.85rem;color:var(--color-muted-foreground,#64748b);text-decoration:none;}" +
  ".yc-collection-back:hover{text-decoration:underline;}" +
  ".yc-collection-entry h1{margin:0;font-size:clamp(1.6rem,4vw,2.4rem);line-height:1.15;}" +
  ".yc-entry-meta{margin:0;font-size:.8rem;color:var(--color-muted-foreground,#64748b);}" +
  ".yc-entry-image{width:100%;max-height:26rem;object-fit:cover;border-radius:var(--radius-lg,12px);}" +
  ".yc-entry-excerpt{margin:0;font-size:1.05rem;color:var(--color-muted-foreground,#475569);}" +
  ".yc-entry-body p{margin:0 0 .9rem;line-height:1.7;}" +
  ".yc-entry-fields{margin:0;display:grid;grid-template-columns:max-content 1fr;gap:.4rem 1rem;font-size:.9rem;border-top:1px solid var(--color-border,#e2e8f0);padding-top:1rem;}" +
  ".yc-entry-fields dt{font-weight:600;color:var(--color-muted-foreground,#64748b);}" +
  ".yc-entry-fields dd{margin:0;}" +
  "@media (max-width: 768px){.yc-cols-2,.yc-cols-3,.yc-cols-4{grid-template-columns:1fr;}.yc-collection-masonry{columns:1;}.yc-collection-rows .yc-collection-card{flex-direction:column;}.yc-collection-rows .yc-collection-card img{width:100%;max-width:100%;}}";

const SLUG_SAFE = /^[a-z0-9][a-z0-9-]{0,189}$/i;

function formatDate(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
}

function entryImage(entry: { title: string; image: string | null }, context: RenderContext): string {
  const value = entry.image;
  if (!value) return "";
  if (/^https?:\/\//i.test(value)) {
    const href = safeHref(value);
    return href ? `<img src="${escapeHtml(href)}" alt="" loading="lazy" />` : "";
  }
  const media = context.resolveMedia(value);
  if (media?.url) {
    return `<img src="${escapeHtml(media.url)}" alt="${escapeHtml(media.alt ?? entry.title)}" loading="lazy" />`;
  }
  return "";
}

function sortEntries(entries: ResolvedCollectionEntry[], orderBy: string): ResolvedCollectionEntry[] {
  const sorted = [...entries];
  const bySlug = (a: ResolvedCollectionEntry, b: ResolvedCollectionEntry) => a.slug.localeCompare(b.slug);
  if (orderBy === "published-asc") {
    sorted.sort((a, b) => (a.publishedAt ?? "").localeCompare(b.publishedAt ?? "") || bySlug(a, b));
  } else if (orderBy === "published-desc") {
    sorted.sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? "") || bySlug(a, b));
  } else if (orderBy === "title-asc") {
    sorted.sort((a, b) => a.title.localeCompare(b.title) || bySlug(a, b));
  } else if (orderBy === "manual") {
    sorted.sort((a, b) => a.sortOrder - b.sortOrder || bySlug(a, b));
  }
  return sorted;
}

export const collectionListRenderer: BlockRenderer = (block, context) => {
  const p = props(block);
  const collectionId = typeof p.collectionId === "string" ? p.collectionId.trim() : "";
  const collection = collectionId && context.collections ? context.collections[collectionId] : undefined;

  if (!collection) {
    const builderMode = context.collectionNames !== undefined;
    if (!builderMode) return "";
    const name = collectionId && context.collectionNames ? context.collectionNames[collectionId] : undefined;
    const label = name
      ? `Collection: ${name} — no published entries yet.`
      : "No collection bound — choose one in the inspector.";
    return (
      "<style>" + COLLECTION_CSS + "</style>" +
      blockShell(block, '<div class="yc-collection-placeholder">' + escapeHtml(label) + "</div>")
    );
  }

  const layout = pick(p.layout, ["cards", "list", "masonry", "rows"], "cards");
  const pageSize = Math.min(48, Math.max(1, num(p.pageSize, 6)));
  const columns = Math.min(4, Math.max(1, num(p.columns, 3)));
  const showImage = bool(p.showImage, true);
  const showExcerpt = bool(p.showExcerpt, true);
  const showDate = bool(p.showDate, true);
  const orderBy = pick(p.orderBy, ["published-desc", "published-asc", "title-asc", "manual"], "published-desc");
  const emptyMessage = str(p.emptyMessage, "Nothing published yet.") || "Nothing published yet.";
  const filterField = typeof p.filterField === "string" ? p.filterField.trim() : "";
  const filterValue = typeof p.filterValue === "string" ? p.filterValue : "";

  let entries = collection.entries ?? [];
  if (filterField) {
    entries = entries.filter((entry) => String(entry.data?.[filterField] ?? "") === filterValue);
  }
  entries = sortEntries(entries, orderBy).slice(0, pageSize);

  if (entries.length === 0) {
    return (
      "<style>" + COLLECTION_CSS + "</style>" +
      blockShell(block, '<p class="yc-collection-empty">' + escapeHtml(emptyMessage) + "</p>")
    );
  }

  const containerClass =
    layout === "masonry"
      ? "yc-collection-masonry"
      : layout === "list"
        ? "yc-collection-list-layout"
        : layout === "rows"
          ? "yc-collection-rows"
          : `yc-collection-grid yc-cols-${Math.min(4, Math.max(2, columns))}`;

  const cards = entries
    .map((entry) => {
      const slugSafe = SLUG_SAFE.test(entry.slug) ? entry.slug : "";
      const collectionSlugSafe = SLUG_SAFE.test(collection.slug) ? collection.slug : "";
      const href = slugSafe && collectionSlugSafe ? `/c/${collectionSlugSafe}/${slugSafe}` : "";
      const image = showImage ? entryImage(entry, context) : "";
      const title = href
        ? `<a href="${escapeHtml(href)}"><h3>${escapeHtml(entry.title)}</h3></a>`
        : `<h3>${escapeHtml(entry.title)}</h3>`;
      const excerpt = showExcerpt && entry.excerpt ? `<p class="yc-collection-excerpt">${escapeHtml(entry.excerpt)}</p>` : "";
      const date = showDate && entry.publishedAt ? `<time class="yc-collection-date" datetime="${escapeHtml(entry.publishedAt)}">${escapeHtml(formatDate(entry.publishedAt))}</time>` : "";
      return (
        '<article class="yc-collection-card">' +
        image +
        '<div class="yc-collection-card-body">' +
        title +
        excerpt +
        date +
        "</div>" +
        "</article>"
      );
    })
    .join("");

  return (
    "<style>" + COLLECTION_CSS + "</style>" +
    blockShell(block, `<div class="${containerClass}" data-yc-collection="${escapeHtml(collection.id)}">${cards}</div>`)
  );
};

export const collectionEntryRenderer: BlockRenderer = (block, context) => {
  const p = props(block);
  const entry = context.currentEntry;

  if (!entry) {
    const builderMode = context.collectionNames !== undefined;
    if (!builderMode) return "";
    return (
      "<style>" + COLLECTION_CSS + "</style>" +
      blockShell(
        block,
        '<div class="yc-collection-placeholder">Entry block — renders the published entry bound to this collection’s detail route (/c/…). Open the route to preview real content.</div>',
      )
    );
  }

  const showImage = bool(p.showImage, true);
  const showMeta = bool(p.showMeta, true);
  const showBody = bool(p.showBody, true);
  const align = pick(p.align, ["left", "center"], "left");
  const collection = context.collections?.[entry.collectionId];
  const settings = collection?.settings ?? {};
  const fieldByKey = new Map((collection?.fields ?? []).map((field) => [field.fieldKey, field]));

  const parts: string[] = [];

  if (collection && SLUG_SAFE.test(collection.slug)) {
    parts.push(
      `<a class="yc-collection-back" href="/c/${escapeHtml(collection.slug)}">← ${escapeHtml(collection.name)}</a>`,
    );
  }
  parts.push(`<h1>${escapeHtml(entry.title)}</h1>`);
  if (showMeta && entry.publishedAt) {
    parts.push(`<p class="yc-entry-meta"><time datetime="${escapeHtml(entry.publishedAt)}">${escapeHtml(formatDate(entry.publishedAt))}</time></p>`);
  }
  if (showImage) {
    const image = entryImage(entry, context);
    if (image) parts.push(image.replace("<img", '<img class="yc-entry-image"'));
  }

  if (showBody) {
    const bodyField = typeof settings.bodyField === "string" ? settings.bodyField : "";
    const excerptField = typeof settings.excerptField === "string" ? settings.excerptField : "";
    const imageField = typeof settings.imageField === "string" ? settings.imageField : "";
    const titleField = typeof settings.titleField === "string" ? settings.titleField : "";
    const slugField = typeof settings.slugField === "string" ? settings.slugField : "";

    // The excerpt lead renders only when the collection explicitly designates
    // an excerpt field — otherwise it would duplicate the body source.
    if (excerptField && entry.excerpt) {
      parts.push(`<p class="yc-entry-excerpt">${escapeHtml(entry.excerpt)}</p>`);
    }
    const bodyValue = bodyField ? String(entry.data?.[bodyField] ?? "") : "";
    if (bodyValue) {
      const paragraphs = bodyValue
        .split(/\n{2,}/)
        .map((paragraph) => paragraph.trim())
        .filter(Boolean)
        .map((paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, "<br />")}</p>`)
        .join("");
      if (paragraphs) parts.push(`<div class="yc-entry-body">${paragraphs}</div>`);
    }

    // Remaining scalar fields render as a definition list; select options
    // resolve to labels, booleans to Yes/No, references link when resolvable.
    const rows: string[] = [];
    for (const [key, value] of Object.entries(entry.data ?? {})) {
      if (value === undefined || value === null || value === "") continue;
      if ([bodyField, excerptField, imageField, titleField, slugField].includes(key)) continue;
      const field = fieldByKey.get(key);
      const label = field?.label ?? key;
      let rendered: string;
      if (field?.type === "boolean") {
        rendered = value === true || value === "true" || value === "1" ? "Yes" : "No";
      } else if (field?.type === "select" || field?.type === "radio") {
        const option = (field.options ?? []).find((item) => item.value === String(value));
        rendered = escapeHtml(option?.label ?? String(value));
      } else if (field?.type === "reference" && field.referenceCollectionId) {
        const target = context.collections?.[field.referenceCollectionId];
        const targetEntry = target?.entries?.find((item) => item.id === String(value) || item.slug === String(value));
        rendered =
          target && target.hasRoutes && targetEntry && SLUG_SAFE.test(targetEntry.slug)
            ? `<a href="/c/${escapeHtml(target.slug)}/${escapeHtml(targetEntry.slug)}">${escapeHtml(targetEntry.title)}</a>`
            : escapeHtml(String(value));
      } else if (field?.type === "image") {
        continue; // cover image already rendered above
      } else if (field?.type === "url") {
        const href = safeHref(String(value));
        rendered = href && /^https?:\/\//i.test(href) ? `<a href="${escapeHtml(href)}" rel="nofollow noopener" target="_blank">${escapeHtml(href)}</a>` : escapeHtml(String(value));
      } else if (field?.type === "number") {
        rendered = escapeHtml(String(value));
      } else {
        rendered = escapeHtml(String(value));
      }
      rows.push(`<dt>${escapeHtml(label)}</dt><dd>${rendered}</dd>`);
    }
    if (rows.length > 0) {
      parts.push(`<dl class="yc-entry-fields">${rows.join("")}</dl>`);
    }
  }

  return (
    "<style>" + COLLECTION_CSS + "</style>" +
    blockShell(block, `<article class="yc-collection-entry yc-entry-align-${align}">${parts.join("")}</article>`)
  );
};
