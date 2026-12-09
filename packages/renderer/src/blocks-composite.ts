import { cx, escapeHtml, safeHref, type RenderContext } from "./html";
import { arr, blockShell, bool, num, pick, props, str, type BlockRenderer } from "./blocks-layout";

export const heroRenderer: BlockRenderer = (block, context) => {
  const p = props(block);
  const height = pick(p.height, ["sm", "md", "lg", "screen"], "md");
  const align = pick(p.align, ["left", "center"], "center");
  const background = pick(p.background, ["none", "image", "gradient", "mesh", "video"], "none");
  const media = typeof p.mediaId === "string" ? context.resolveMedia(p.mediaId) : null;
  const overlay = Math.min(0.85, Math.max(0, num(p.overlay, 0.2)));
  const buttons = arr<{ label?: string; href?: string; style?: string }>(p.buttons);
  const subheadings = arr<{ text?: string }>(p.subheading);
  const heading = (p.heading as { text?: string } | undefined)?.text ?? str(p.heading);
  const size = { sm: "24rem", md: "34rem", lg: "44rem", screen: "calc(100vh - 4rem)" }[height];
  const bgStyle =
    background === "image" && media
      ? ' style="background-image:linear-gradient(rgb(0 0 0 / ' + overlay + "),rgb(0 0 0 / " + overlay + ")),url(&quot;" + escapeHtml(media.url) + "&quot;);background-size:cover;background-position:center;color:#fff;"
      : background === "gradient"
        ? ' style="background-image:var(--gradient-hero);"'
        : background === "mesh"
          ? ' style="background-image:var(--gradient-mesh,var(--gradient-hero));"'
          : "";
  const video = background === "video" && typeof (p as { src?: string }).src === "string"
    ? '<video class="yc-hero-video" autoplay muted loop playsinline aria-hidden="true"><source src="' + escapeHtml((p as { src?: string }).src as string) + '" /></video>'
    : "";
  const buttonHtml = buttons
    .map((button) => {
      const href = safeHref(button.href);
      if (!href) return "";
      const variant = pick(button.style, ["primary", "secondary", "outline", "ghost", "link"], "primary");
      return '<a class="yc-btn yc-btn-' + variant + '" href="' + escapeHtml(href) + '">' + escapeHtml(str(button.label)) + "</a>";
    })
    .join("");
  const css =
    ".yc-hero{display:flex;flex-direction:column;justify-content:center;padding:4rem 1.5rem;min-height:" + size + ";}" +
    ".yc-hero-inner{max-width:56rem;margin:0 auto;display:flex;flex-direction:column;gap:1.25rem;align-items:" + (align === "center" ? "center" : "flex-start") + ";text-align:" + align + ";}" +
    ".yc-hero-eyebrow{font-size:.875rem;letter-spacing:.08em;text-transform:uppercase;opacity:.8;}" +
    ".yc-hero h1{font-size:clamp(2.25rem,5vw,4rem);line-height:1.05;margin:0;}" +
    ".yc-hero-buttons{display:flex;gap:.75rem;flex-wrap:wrap;}" +
    ".yc-hero-video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:.55;}" +
    ".yc-hero{position:relative;overflow:hidden;}";
  const inner =
    '<div class="yc-hero-inner">' +
    (str(p.eyebrow) ? '<p class="yc-hero-eyebrow">' + escapeHtml(str(p.eyebrow)) + "</p>" : "") +
    (heading ? "<h1>" + escapeHtml(heading) + "</h1>" : "") +
    subheadings.map((item) => '<p class="yc-hero-sub">' + escapeHtml(str(item.text)) + "</p>").join("") +
    (buttonHtml ? '<div class="yc-hero-buttons">' + buttonHtml + "</div>" : "") +
    (str(p.socialProof) ? '<p class="yc-hero-proof">' + escapeHtml(str(p.socialProof)) + "</p>" : "") +
    "</div>";
  return "<style>" + css + "</style>" + blockShell(block, video + inner, "yc-hero-" + height, undefined) + (bgStyle ? "" : "");
};

export const ctaButtonRenderer: BlockRenderer = (block) => {
  const p = props(block);
  const href = safeHref(p.href);
  const label = str(p.label, "Learn more");
  const variant = pick(p.variant, ["primary", "secondary", "outline", "ghost", "link"], "primary");
  const size = pick(p.size, ["sm", "md", "lg"], "md");
  const align = pick(p.align, ["left", "center", "right"], "left");
  const icon = str(p.icon);
  const iconHtml = icon ? '<span class="yc-btn-icon" data-icon="' + escapeHtml(icon.replace(/[^a-z0-9-]/g, "")) + '" aria-hidden="true"></span>' : "";
  const inner = str(p.iconPosition) === "left" ? iconHtml + escapeHtml(label) : escapeHtml(label) + iconHtml;
  const classes = cx("yc-btn", "yc-btn-" + variant, "yc-btn-" + size, bool(p.fullWidth) && "yc-btn-block");
  const link = href
    ? '<a class="' + classes + '" href="' + escapeHtml(href) + '"' + (bool(p.newTab) ? ' target="_blank" rel="noopener noreferrer"' : "") +
      (str(p.analyticsEvent) ? ' data-analytics-event="' + escapeHtml(str(p.analyticsEvent).replace(/[^a-zA-Z0-9_.-]/g, "")) + '"' : "") + ">" + inner + "</a>"
    : '<span class="' + classes + '">' + inner + "</span>";
  return blockShell(block, '<div class="yc-align-' + align + '">' + link + "</div>");
};

export const statsRenderer: BlockRenderer = (block) => {
  const p = props(block);
  const items = arr<{ value?: string | number; label?: string; suffix?: string }>(p.items);
  if (!items.length) return "";
  const columns = Math.min(6, Math.max(1, num(p.columns, 3)));
  const css =
    ".yc-stats{display:grid;grid-template-columns:repeat(" + columns + ",minmax(0,1fr));gap:2rem;text-align:center;}" +
    ".yc-stats dt{font-size:clamp(2rem,4vw,3rem);font-weight:800;line-height:1;}" +
    ".yc-stats dd{margin:.5rem 0 0;color:var(--color-muted-foreground);}" +
    "@media (max-width:640px){.yc-stats{grid-template-columns:repeat(2,minmax(0,1fr));}}";
  const body = items
    .map((item) => "<div>" + '<dt data-count="' + escapeHtml(String(item.value ?? "")) + '"' + (bool(p.animate) ? ' class="yc-count"' : "") + ">" +
      escapeHtml(String(item.value ?? "")) + escapeHtml(str(item.suffix)) + "</dt><dd>" + escapeHtml(str(item.label)) + "</dd></div>")
    .join("");
  return "<style>" + css + "</style>" + blockShell(block, '<dl class="yc-stats">' + body + "</dl>");
};

export const faqRenderer: BlockRenderer = (block) => {
  const p = props(block);
  const items = arr<{ question?: string; answer?: string }>(p.items);
  if (!items.length) return "";
  const columns = pick(p.layout, ["single", "two-column"], "single") === "two-column" ? 2 : 1;
  const body = items
    .map((item, index) => {
      const open = bool(p.openFirst) && index === 0 ? " open" : "";
      return "<details" + open + "><summary>" + escapeHtml(str(item.question)) + "</summary><div>" + escapeHtml(str(item.answer)).replace(/\n/g, "<br />") + "</div></details>";
    })
    .join("");
  const css =
    ".yc-faq{display:grid;grid-template-columns:repeat(" + columns + ",minmax(0,1fr));gap:1rem;}" +
    ".yc-faq details{border:1px solid var(--color-border);border-radius:var(--radius);padding:1rem 1.25rem;}" +
    ".yc-faq summary{cursor:pointer;font-weight:600;}" +
    ".yc-faq details[open] summary{margin-bottom:.75rem;}" +
    ".yc-faq div{color:var(--color-muted-foreground);}";
  return "<style>" + css + "</style>" + blockShell(block, '<div class="yc-faq">' + body + "</div>");
};

export const testimonialsRenderer: BlockRenderer = (block, context) => {
  const p = props(block);
  const items = arr<{ quote?: string; author?: string; role?: string; avatarMediaId?: string; rating?: number }>(p.items);
  if (!items.length) return "";
  const columns = Math.min(4, Math.max(1, num(p.columns, 3)));
  const css = ".yc-testimonials{display:grid;grid-template-columns:repeat(" + columns + ",minmax(0,1fr));gap:1.5rem;}" +
    ".yc-testimonial{background:var(--color-card);border-radius:var(--radius);padding:1.5rem;box-shadow:var(--shadow-sm);margin:0;}" +
    ".yc-testimonial footer{display:flex;align-items:center;gap:.75rem;margin-top:1rem;font-size:.875rem;}" +
    "@media (max-width:768px){.yc-testimonials{grid-template-columns:minmax(0,1fr);}}";
  const body = items
    .map((item) => {
      const avatar = typeof item.avatarMediaId === "string" ? context.resolveMedia(item.avatarMediaId) : null;
      const stars = typeof item.rating === "number" ? '<p class="yc-rating" aria-label="' + Math.round(item.rating) + ' out of 5 stars">' + "\u2605".repeat(Math.max(0, Math.min(5, Math.round(item.rating)))) + "</p>" : "";
      return '<figure class="yc-testimonial">' + stars + "<blockquote><p>" + escapeHtml(str(item.quote)) + "</p></blockquote>" +
        "<footer>" + (avatar ? '<img src="' + escapeHtml(avatar.url) + '" alt="" width="32" height="32" loading="lazy" />' : "") +
        "<cite>" + escapeHtml(str(item.author)) + (str(item.role) ? ' <span class="yc-muted">' + escapeHtml(str(item.role)) + "</span>" : "") + "</cite></footer></figure>";
    })
    .join("");
  return "<style>" + css + "</style>" + blockShell(block, '<div class="yc-testimonials">' + body + "</div>");
};

export const teamRenderer: BlockRenderer = (block, context) => {
  const p = props(block);
  const members = arr<{ name?: string; role?: string; bio?: string; photoMediaId?: string; links?: { label?: string; href?: string }[] }>(p.members);
  if (!members.length) return "";
  const columns = Math.min(5, Math.max(1, num(p.columns, 3)));
  const css = ".yc-team{display:grid;grid-template-columns:repeat(" + columns + ",minmax(0,1fr));gap:2rem;text-align:center;}" +
    ".yc-team img{border-radius:9999px;width:6rem;height:6rem;object-fit:cover;margin:0 auto 1rem;display:block;}" +
    ".yc-team h3{margin:0;font-size:1rem;}.yc-team p{margin:.25rem 0;color:var(--color-muted-foreground);font-size:.9rem;}" +
    "@media (max-width:640px){.yc-team{grid-template-columns:repeat(2,minmax(0,1fr));}}";
  const body = members
    .map((member) => {
      const photo = typeof member.photoMediaId === "string" ? context.resolveMedia(member.photoMediaId) : null;
      const links = arr<{ label?: string; href?: string }>(member.links)
        .map((link) => {
          const href = safeHref(link.href);
          return href ? '<a href="' + escapeHtml(href) + '" rel="noopener">' + escapeHtml(str(link.label)) + "</a>" : "";
        })
        .filter(Boolean)
        .join(" ");
      return "<article>" + (photo ? '<img src="' + escapeHtml(photo.url) + '" alt="' + escapeHtml(str(member.name)) + '" loading="lazy" width="96" height="96" />' : "") +
        "<h3>" + escapeHtml(str(member.name)) + "</h3>" + (str(member.role) ? "<p>" + escapeHtml(str(member.role)) + "</p>" : "") +
        (str(member.bio) ? "<p>" + escapeHtml(str(member.bio)) + "</p>" : "") + (links ? "<p>" + links + "</p>" : "") + "</article>";
    })
    .join("");
  return "<style>" + css + "</style>" + blockShell(block, '<div class="yc-team">' + body + "</div>");
};

export const featureGridRenderer: BlockRenderer = (block) => {
  const p = props(block);
  const features = arr<{ title?: string; description?: string; icon?: string }>(p.features);
  if (!features.length) return "";
  const columns = Math.min(6, Math.max(1, num(p.columns, 3)));
  const style = pick(p.style, ["cards", "bordered", "simple", "icon-left"], "cards");
  const css = ".yc-features{display:grid;grid-template-columns:repeat(" + columns + ",minmax(0,1fr));gap:1.5rem;}" +
    ".yc-feature h3{margin:.75rem 0 .25rem;font-size:1.05rem;}" +
    ".yc-feature p{margin:0;color:var(--color-muted-foreground);}" +
    ".yc-features-cards .yc-feature{background:var(--color-card);border-radius:var(--radius);padding:1.5rem;box-shadow:var(--shadow-sm);}" +
    ".yc-features-bordered .yc-feature{border:1px solid var(--color-border);border-radius:var(--radius);padding:1.5rem;}" +
    ".yc-features-icon-left .yc-feature{display:flex;gap:1rem;align-items:flex-start;}" +
    ".yc-feature-icon{display:inline-flex;width:2.5rem;height:2.5rem;align-items:center;justify-content:center;border-radius:var(--radius);background:var(--color-muted);}" +
    "@media (max-width:768px){.yc-features{grid-template-columns:minmax(0,1fr);}}";
  const body = features
    .map((feature) => {
      const icon = str(feature.icon)
        ? '<span class="yc-feature-icon" data-icon="' + escapeHtml(str(feature.icon).replace(/[^a-z0-9-]/g, "")) + '" aria-hidden="true"></span>'
        : "";
      return '<article class="yc-feature">' + icon + "<div>" + "<h3>" + escapeHtml(str(feature.title)) + "</h3>" +
        "<p>" + escapeHtml(str(feature.description)) + "</p></div></article>";
    })
    .join("");
  return "<style>" + css + "</style>" + blockShell(block, '<div class="yc-features yc-features-' + style + '">' + body + "</div>", "yc-features-" + style);
};

export const timelineRenderer: BlockRenderer = (block) => {
  const p = props(block);
  const items = arr<{ date?: string; title?: string; description?: string }>(p.items);
  if (!items.length) return "";
  const css = ".yc-timeline{list-style:none;padding:0;margin:0;display:flex;flex-direction:column;gap:1.5rem;border-left:2px solid var(--color-border);padding-left:1.5rem;}" +
    ".yc-timeline time{font-size:.8rem;letter-spacing:.05em;text-transform:uppercase;color:var(--color-muted-foreground);}" +
    ".yc-timeline h3{margin:.25rem 0;font-size:1.1rem;}.yc-timeline p{margin:0;color:var(--color-muted-foreground);}";
  const body = items
    .map((item) => "<li>" + (str(item.date) ? "<time>" + escapeHtml(str(item.date)) + "</time>" : "") +
      "<h3>" + escapeHtml(str(item.title)) + "</h3>" + (str(item.description) ? "<p>" + escapeHtml(str(item.description)) + "</p>" : "") + "</li>")
    .join("");
  return "<style>" + css + "</style>" + blockShell(block, '<ol class="yc-timeline">' + body + "</ol>");
};

export const pricingTableRenderer: BlockRenderer = (block) => {
  const p = props(block);
  const plans = arr<{ name?: string; price?: string; period?: string; description?: string; features?: string[]; ctaLabel?: string; ctaHref?: string; highlighted?: boolean }>(p.plans);
  if (!plans.length) return "";
  const css = ".yc-pricing{display:grid;grid-template-columns:repeat(auto-fit,minmax(16rem,1fr));gap:1.5rem;}" +
    ".yc-plan{background:var(--color-card);border:1px solid var(--color-border);border-radius:var(--radius);padding:2rem;display:flex;flex-direction:column;gap:1rem;}" +
    ".yc-plan-highlighted{border-color:var(--color-primary);box-shadow:var(--shadow-lg);}" +
    ".yc-plan-price{font-size:2.5rem;font-weight:800;line-height:1;margin:0;}" +
    ".yc-plan ul{list-style:none;padding:0;display:flex;flex-direction:column;gap:.5rem;}";
  const body = plans
    .map((plan) => {
      const href = safeHref(plan.ctaHref);
      return '<article class="yc-plan' + (bool(plan.highlighted) ? " yc-plan-highlighted" : "") + '">' +
        "<h3>" + escapeHtml(str(plan.name)) + "</h3>" +
        '<p class="yc-plan-price">' + escapeHtml(str(plan.price)) + (str(plan.period) ? '<span class="yc-muted">/' + escapeHtml(str(plan.period)) + "</span>" : "") + "</p>" +
        (str(plan.description) ? "<p>" + escapeHtml(str(plan.description)) + "</p>" : "") +
        "<ul>" + arr<string>(plan.features).map((feature) => "<li>" + escapeHtml(str(feature)) + "</li>").join("") + "</ul>" +
        (href ? '<a class="yc-btn yc-btn-primary" href="' + escapeHtml(href) + '">' + escapeHtml(str(plan.ctaLabel, "Choose plan")) + "</a>" : "") +
        "</article>";
    })
    .join("");
  return "<style>" + css + "</style>" + blockShell(block, '<div class="yc-pricing">' + body + "</div>");
};

export const contactCardRenderer: BlockRenderer = (block) => {
  const p = props(block);
  const lines = arr<{ label?: string; value?: string; href?: string; icon?: string }>(p.lines);
  const css = ".yc-contact{background:var(--color-card);border-radius:var(--radius);padding:1.5rem;box-shadow:var(--shadow-sm);}" +
    ".yc-contact dl{display:grid;grid-template-columns:auto 1fr;gap:.5rem 1rem;margin:0;}.yc-contact dt{color:var(--color-muted-foreground);}";
  const body = lines
    .map((line) => {
      const href = safeHref(line.href);
      const value = href ? '<a href="' + escapeHtml(href) + '">' + escapeHtml(str(line.value)) + "</a>" : escapeHtml(str(line.value));
      return "<dt>" + escapeHtml(str(line.label)) + "</dt><dd>" + value + "</dd>";
    })
    .join("");
  return "<style>" + css + "</style>" + blockShell(block, '<div class="yc-contact">' + (str(p.heading) ? "<h2>" + escapeHtml(str(p.heading)) + "</h2>" : "") + "<dl>" + body + "</dl></div>");
};

export const newsletterRenderer: BlockRenderer = (block) => {
  const p = props(block);
  const layout = pick(p.layout, ["inline", "stacked"], "inline");
  const consent = str(p.consentLabel);
  const css = ".yc-newsletter-form{display:flex;gap:.75rem;flex-wrap:wrap;}" +
    ".yc-newsletter-stacked .yc-newsletter-form{flex-direction:column;align-items:stretch;}" +
    ".yc-newsletter-form input{flex:1;min-width:12rem;padding:.75rem 1rem;border:1px solid var(--color-input);border-radius:var(--radius);background:var(--color-background);color:var(--color-foreground);}";
  return "<style>" + css + "</style>" + blockShell(
    block,
    (str(p.heading) ? "<h2>" + escapeHtml(str(p.heading)) + "</h2>" : "") +
      (str(p.description) ? "<p>" + escapeHtml(str(p.description)) + "</p>" : "") +
      '<form class="yc-newsletter-form" method="post" action="/api/v1/newsletter/subscribe" data-yc-newsletter="true">' +
      '<label class="yc-visually-hidden" for="yc-nl-' + block.id + '">Email address</label>' +
      '<input id="yc-nl-' + block.id + '" type="email" name="email" autocomplete="email" required placeholder="' + escapeHtml(str(p.placeholder, "you@example.com")) + '" />' +
      '<button class="yc-btn yc-btn-primary" type="submit">' + escapeHtml(str(p.buttonLabel, "Subscribe")) + "</button>" +
      (consent ? '<p class="yc-consent"><small>' + escapeHtml(consent) + "</small></p>" : "") + "</form>",
    "yc-newsletter-" + layout,
  );
};

export const formRenderer: BlockRenderer = (block, context) => {
  const p = props(block);
  const forms = (context as RenderContext & { forms?: Record<string, { id: string; name: string; fields: { key: string; label: string; type: string; required?: boolean; options?: string[] }[] }> }).forms;
  const form = forms && typeof p.formId === "string" ? forms[p.formId] : undefined;
  if (!form) return "";
  const layout = pick(p.layout, ["stacked", "two-column"], "stacked");
  const css = ".yc-form-fields{display:grid;gap:1rem;grid-template-columns:repeat(" + (layout === "two-column" ? 2 : 1) + ",minmax(0,1fr));}" +
    ".yc-field{display:flex;flex-direction:column;gap:.35rem;}.yc-field input,.yc-field textarea,.yc-field select{padding:.65rem .85rem;border:1px solid var(--color-input);border-radius:var(--radius);background:var(--color-background);color:var(--color-foreground);}";
  const fields = form.fields
    .map((field) => {
      const name = field.key.replace(/[^a-z0-9_]/gi, "");
      if (!name) return "";
      const label = bool(p.showLabels, true) ? "<label for=\"fs-" + block.id + "-" + name + "\">" + escapeHtml(field.label) + (field.required ? ' <span aria-hidden="true">*</span>' : "") + "</label>" : "";
      const required = field.required ? " required" : "";
      if (field.type === "textarea") return '<div class="yc-field">' + label + '<textarea id="fs-' + block.id + "-" + name + '" name="' + name + '" rows="4"' + required + "></textarea></div>";
      if (field.type === "boolean") return '<div class="yc-field"><label><input type="checkbox" name="' + name + '" /> ' + escapeHtml(field.label) + "</label></div>";
      if (field.type === "select") {
        const options = (field.options ?? []).map((option) => '<option value="' + escapeHtml(option) + '">' + escapeHtml(option) + "</option>").join("");
        return '<div class="yc-field">' + label + '<select id="fs-' + block.id + "-" + name + '" name="' + name + '"' + required + ">" + options + "</select></div>";
      }
      const type = field.type === "email" ? "email" : field.type === "number" ? "number" : field.type === "date" ? "date" : "text";
      return '<div class="yc-field">' + label + '<input id="fs-' + block.id + "-" + name + '" type="' + type + '" name="' + name + '"' + required + " /></div>";
    })
    .join("");
  return "<style>" + css + "</style>" + blockShell(
    block,
    '<form class="yc-form" method="post" enctype="application/x-www-form-urlencoded" data-yc-form-id="' + escapeHtml(form.id) + '">' +
      '<div class="yc-form-fields">' + fields + "</div>" +
      '<button class="yc-btn yc-btn-primary" type="submit">' + escapeHtml(str(p.submitLabel, "Send")) + "</button>" +
      (str(p.successMessage) ? '<p class="yc-form-success" hidden>' + escapeHtml(str(p.successMessage)) + "</p>" : "") +
      "</form>",
  );
};
