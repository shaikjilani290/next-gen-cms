import { cx, escapeHtml, safeHref, type RenderContext, type ResolvedForm, type ResolvedFormField } from "./html";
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

const FORM_CSS =
  ".yc-field{display:flex;flex-direction:column;gap:.35rem;min-width:0;}" +
  ".yc-field-full{grid-column:1/-1;}" +
  ".yc-field-label{font-size:.85rem;font-weight:500;color:var(--color-foreground);}" +
  ".yc-field input:not([type=checkbox]):not([type=radio]):not([type=hidden]),.yc-field textarea,.yc-field select{padding:.65rem .85rem;border:1px solid var(--color-input);border-radius:var(--radius);background:var(--color-background);color:var(--color-foreground);font:inherit;width:100%;}" +
  ".yc-field input:focus,.yc-field textarea:focus,.yc-field select:focus{outline:2px solid var(--color-ring);outline-offset:1px;}" +
  ".yc-req{color:var(--color-destructive,#dc2626);}" +
  ".yc-field-help{font-size:.75rem;color:var(--color-muted-foreground);margin:0;}" +
  ".yc-field-error{font-size:.75rem;color:var(--color-destructive,#dc2626);}" +
  ".yc-radio-group{border:0;padding:0;margin:0;display:flex;flex-direction:column;gap:.4rem;}" +
  ".yc-radio-choice{display:flex;align-items:center;gap:.5rem;}" +
  ".yc-radio-choice input{width:auto;}" +
  ".yc-check{display:flex;align-items:flex-start;gap:.5rem;}" +
  ".yc-check input{width:auto;margin-top:.2rem;}" +
  ".yc-check label{font-size:.85rem;}" +
  ".yc-form-hp{position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden;}" +
  ".yc-form-notice{font-size:.85rem;padding:.6rem .8rem;border-radius:var(--radius);margin:.25rem 0 0;}" +
  ".yc-form-notice-error{background:rgba(220,38,38,.1);color:var(--color-destructive,#dc2626);}" +
  ".yc-form-notice-success{background:rgba(22,163,74,.12);color:var(--color-success,#16a34a);}" +
  ".yc-form-success{font-size:.9rem;color:var(--color-success,#16a34a);margin:.25rem 0 0;}" +
  ".yc-form-placeholder{border:1.5px dashed var(--color-border,#cbd5e1);border-radius:var(--radius);padding:1.2rem;text-align:center;font-size:.85rem;color:var(--color-muted-foreground,#64748b);}" +
  ".yc-form .yc-btn{margin-top:.25rem;align-self:flex-start;}";

export const formRenderer: BlockRenderer = (block, context) => {
  const p = props(block);
  const formId = typeof p.formId === "string" ? p.formId.trim() : "";
  const form = formId && context.forms ? context.forms[formId] : undefined;

  if (!form) {
    // Builder mode is signalled by the presence of `formNames` (the public
    // renderer never passes it): unresolved forms get an actionable dashed
    // placeholder so authors can see and select the block. Public output
    // renders nothing — form existence never leaks.
    const builderMode = context.formNames !== undefined;
    const name = formId && context.formNames ? context.formNames[formId] : undefined;
    if (!name && !builderMode) return "";
    const label = name
      ? `Form: ${name} — not published yet.`
      : "No form selected — choose one in the inspector.";
    return (
      "<style>" + FORM_CSS + "</style>" +
      blockShell(block, '<div class="yc-form-placeholder">' + escapeHtml(label) + "</div>")
    );
  }

  const layout = pick(p.layout, ["stacked", "two-column"], "stacked");
  const showLabels = bool(p.showLabels, true);
  const submitLabel = str(p.submitLabel) || str(form.settings?.submitLabel) || "Send";
  const successMessage = str(p.successMessage) || str(form.settings?.successMessage) || "Thanks! Your message was sent.";
  const honeypot = typeof form.settings?.honeypotField === "string" ? form.settings.honeypotField.trim() : "";
  const preview = !form.publicKey;
  const css = FORM_CSS + ".yc-form-fields{display:grid;gap:1.1rem;grid-template-columns:repeat(" + (layout === "two-column" ? "2" : "1") + ",minmax(0,1fr));}";

  // Archived forms stay visible as a static notice — no controls, no action.
  if (form.disabled === true) {
    return (
      "<style>" + css + "</style>" +
      blockShell(block, '<div class="yc-form-placeholder">' + escapeHtml(form.name) + " is no longer accepting submissions.</div>")
    );
  }

  const renderField = (field: ResolvedFormField): string => {
    const name = field.key.replace(/[^a-z0-9_]/gi, "");
    if (!name) return "";
    const id = "fs-" + block.id + "-" + name;
    const requiredAttr = field.required ? " required" : "";
    const widthClass = field.width === "half" ? " yc-field-half" : field.width === "full" ? " yc-field-full" : "";
    const placeholderAttr = field.placeholder ? ' placeholder="' + escapeHtml(field.placeholder) + '"' : "";
    const defaultValue = field.defaultValue === undefined || field.defaultValue === null ? "" : String(field.defaultValue);
    const valueAttr = defaultValue !== "" ? ' value="' + escapeHtml(defaultValue) + '"' : "";
    const helpId = field.helpText ? ' aria-describedby="' + id + '-help"' : "";
    const helpHtml = field.helpText ? '<p class="yc-field-help" id="' + id + '-help">' + escapeHtml(field.helpText) + "</p>" : "";
    const errorHtml = '<span class="yc-field-error" hidden data-for="' + escapeHtml(name) + '"></span>';
    const reqStar = field.required ? ' <span class="yc-req" aria-hidden="true">*</span>' : "";

    let control = "";
    switch (field.type) {
      case "hidden":
        control = '<input type="hidden" name="' + escapeHtml(name) + '" value="' + escapeHtml(String(field.hiddenValue ?? "")) + '" />';
        break;
      case "textarea":
        control =
          '<textarea id="' + id + '" name="' + escapeHtml(name) + '" rows="4"' + requiredAttr + placeholderAttr + helpId + ">" +
          escapeHtml(defaultValue) + "</textarea>";
        break;
      case "select": {
        const opts = (field.options ?? [])
          .map((option) => {
            const value = typeof option === "string" ? option : String(option?.value ?? "");
            const label = typeof option === "string" ? option : String(option?.label ?? value);
            const selected = defaultValue === value ? " selected" : "";
            return '<option value="' + escapeHtml(value) + '"' + selected + ">" + escapeHtml(label) + "</option>";
          })
          .join("");
        const lead = field.required
          ? defaultValue === "" ? '<option value="" disabled selected></option>' : ""
          : '<option value=""></option>';
        control = '<select id="' + id + '" name="' + escapeHtml(name) + '"' + requiredAttr + helpId + ">" + lead + opts + "</select>";
        break;
      }
      case "radio": {
        const opts = (field.options ?? [])
          .map((option, index) => {
            const value = typeof option === "string" ? option : String(option?.value ?? "");
            const label = typeof option === "string" ? option : String(option?.label ?? value);
            const optId = id + "-opt" + index;
            const checked = defaultValue === value ? " checked" : "";
            return (
              '<span class="yc-radio-choice"><input type="radio" id="' + optId + '" name="' + escapeHtml(name) + '" value="' +
              escapeHtml(value) + '"' + requiredAttr + checked + ' /><label for="' + optId + '">' + escapeHtml(label) + "</label></span>"
            );
          })
          .join("");
        control =
          '<fieldset class="yc-radio-group"><legend class="yc-field-label">' + escapeHtml(field.label) + reqStar + "</legend>" + opts + "</fieldset>";
        break;
      }
      case "checkbox":
      case "consent": {
        const boxLabel = field.type === "consent" && field.consentLabel ? field.consentLabel : field.label;
        const checked = defaultValue === "true" || defaultValue === "on" ? " checked" : "";
        control =
          '<span class="yc-check"><input type="checkbox" id="' + id + '" name="' + escapeHtml(name) + '" value="true"' + requiredAttr + checked + helpId +
          ' /><label for="' + id + '">' + escapeHtml(boxLabel) + reqStar + "</label></span>";
        break;
      }
      case "number": {
        const minAttr = typeof field.min === "number" ? ' min="' + field.min + '"' : "";
        const maxAttr = typeof field.max === "number" ? ' max="' + field.max + '"' : "";
        control = '<input type="number" id="' + id + '" name="' + escapeHtml(name) + '"' + minAttr + maxAttr + requiredAttr + placeholderAttr + helpId + " />";
        break;
      }
      case "email":
        control = '<input type="email" id="' + id + '" name="' + escapeHtml(name) + '" autocomplete="email"' + requiredAttr + placeholderAttr + valueAttr + helpId + " />";
        break;
      case "phone":
        control = '<input type="tel" id="' + id + '" name="' + escapeHtml(name) + '" autocomplete="tel"' + requiredAttr + placeholderAttr + valueAttr + helpId + " />";
        break;
      case "url":
        control = '<input type="url" id="' + id + '" name="' + escapeHtml(name) + '"' + requiredAttr + placeholderAttr + valueAttr + helpId + " />";
        break;
      case "date":
        control = '<input type="date" id="' + id + '" name="' + escapeHtml(name) + '"' + requiredAttr + valueAttr + helpId + " />";
        break;
      case "time":
        control = '<input type="time" id="' + id + '" name="' + escapeHtml(name) + '"' + requiredAttr + valueAttr + helpId + " />";
        break;
      default:
        control = '<input type="text" id="' + id + '" name="' + escapeHtml(name) + '"' + requiredAttr + placeholderAttr + valueAttr + helpId + " />";
    }

    if (field.type === "hidden") {
      return '<div class="yc-field' + widthClass + '">' + control + "</div>";
    }
    const hasInnerLabel = field.type === "radio" || field.type === "checkbox" || field.type === "consent";
    const labelHtml =
      showLabels && !hasInnerLabel
        ? '<label class="yc-field-label" for="' + id + '">' + escapeHtml(field.label) + reqStar + "</label>"
        : "";
    return '<div class="yc-field' + widthClass + '">' + labelHtml + control + helpHtml + errorHtml + "</div>";
  };

  const fieldsHtml = (form.fields ?? []).map(renderField).join("");
  const honeypotHtml = honeypot
    ? '<input type="text" name="' + escapeHtml(honeypot) + '" value="" tabindex="-1" autocomplete="off" aria-hidden="true" class="yc-form-hp" />'
    : "";
  const actionAttr = preview ? "" : ' action="/api/v1/public/forms/' + escapeHtml(String(form.publicKey)) + '/submit"';
  const previewAttr = preview ? ' data-yc-form-preview="true"' : "";

  return (
    "<style>" + css + "</style>" +
    blockShell(
      block,
      '<form class="yc-form" method="post" enctype="application/x-www-form-urlencoded"' + actionAttr + previewAttr +
        ' data-yc-form-id="' + escapeHtml(form.id) + '" data-yc-form-runtime="true"' +
        (honeypot ? ' data-yc-form-honeypot="' + escapeHtml(honeypot) + '"' : "") + ">" +
        '<div class="yc-form-fields">' + fieldsHtml + "</div>" +
        honeypotHtml +
        '<button class="yc-btn yc-btn-primary" type="submit">' + escapeHtml(submitLabel) + "</button>" +
        '<p class="yc-form-notice" hidden></p>' +
        '<p class="yc-form-success" hidden>' + escapeHtml(successMessage) + "</p>" +
        "</form>",
    )
  );
};
