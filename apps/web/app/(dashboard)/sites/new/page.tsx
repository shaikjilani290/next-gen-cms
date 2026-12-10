"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";
import type { Site, ThemeSummary } from "@/lib/types";
import { Badge, Button, Card, Field, Input, Select, Spinner, Textarea, useToast } from "@/components/ui";

const CATEGORIES = ["business", "agency", "portfolio", "blog", "saas", "restaurant", "personal", "ecommerce"];

function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 63);
}

interface ThemeDetail {
  slug: string;
  name: string;
  version: string;
  description: string;
  pages: { slug: string; title: string; layout?: string }[];
  tokens?: Record<string, unknown>;
  capabilities?: Record<string, boolean>;
}

const STEPS = ["Website", "Theme", "Brand", "Create", "Builder"];

export default function NewSiteWizard() {
  const router = useRouter();
  const { activeOrganization } = useSession();
  const { push } = useToast();

  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [category, setCategory] = useState("business");
  const [description, setDescription] = useState("");

  const [themes, setThemes] = useState<ThemeSummary[] | null>(null);
  const [selectedTheme, setSelectedTheme] = useState<string | null>(null);
  const [themeDetail, setThemeDetail] = useState<ThemeDetail | null>(null);
  const [themeLoading, setThemeLoading] = useState(false);

  const [brandName, setBrandName] = useState("");
  const [primaryColor, setPrimaryColor] = useState("#2563eb");
  const [secondaryColor, setSecondaryColor] = useState("#0f172a");
  const [headingFont, setHeadingFont] = useState("");
  const [bodyFont, setBodyFont] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactPhone, setContactPhone] = useState("");

  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createdSite, setCreatedSite] = useState<Site | null>(null);

  useEffect(() => {
    if (step !== 1) return;
    api
      .get("/themes")
      .then((json) => setThemes(json.items ?? []))
      .catch(() => setThemes([]));
  }, [step]);

  useEffect(() => {
    if (!slugTouched) setSlug(slugify(name));
  }, [name, slugTouched]);

  const selectTheme = useCallback(async (themeSlug: string) => {
    setSelectedTheme(themeSlug);
    setThemeDetail(null);
    setThemeLoading(true);
    try {
      const detail = await api.get(`/themes/${themeSlug}`);
      setThemeDetail(detail);
      const tokens = detail.tokens ?? {};
      if (typeof tokens.primary === "string") setPrimaryColor(tokens.primary);
      if (typeof tokens.secondary === "string") setSecondaryColor(tokens.secondary);
    } catch {
      push("error", "Could not load theme details");
    } finally {
      setThemeLoading(false);
    }
  }, [push]);

  const canContinue = useMemo(() => {
    if (step === 0) return name.trim().length >= 2 && slug.trim().length >= 2;
    if (step === 1) return selectedTheme !== null;
    return true;
  }, [step, name, slug, selectedTheme]);

  async function create() {
    if (!activeOrganization) return;
    setCreating(true);
    setCreateError(null);
    try {
      // 1. Create the site.
      const site = (await api.post(`/organizations/${activeOrganization.id}/sites`, {
        name: name.trim(),
        slug: slug.trim(),
        category,
        description: description.trim() || undefined,
      })) as Site;

      // 2. Install + activate the theme (creates the missing pages).
      await api.post(`/sites/${site.id}/theme/install/${selectedTheme}`, { activate: true });

      // 3. Persist the brand customization as a settings group.
      await api.patch(`/sites/${site.id}/settings/brand`, {
        brandName: brandName.trim() || name.trim(),
        primaryColor,
        secondaryColor,
        headingFont: headingFont.trim() || undefined,
        bodyFont: bodyFont.trim() || undefined,
        contactEmail: contactEmail.trim() || undefined,
        contactPhone: contactPhone.trim() || undefined,
      });

      setCreatedSite(site);

      // 4. Find the homepage and hand off to the builder.
      const pages = await api.get(`/sites/${site.id}/pages?pageSize=100`);
      const home = (pages.items ?? []).find((p: any) => p.isHomepage || p.slug === "/");
      push("success", `Website "${site.name}" created`);
      if (home) {
        router.push(`/sites/${site.id}/builder/${home.id}`);
      } else {
        router.push(`/sites/${site.id}/pages`);
      }
    } catch (err: any) {
      setCreateError(err?.message ?? "Website creation failed");
      setCreating(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl px-6 py-8">
      <h1 className="text-2xl font-semibold tracking-tight">Create a website</h1>
      <p className="mt-1 text-sm text-[rgb(var(--text-muted))]">Five short steps and your site opens in the visual builder.</p>

      {/* stepper */}
      <ol className="mt-6 flex items-center gap-2" aria-label="Progress">
        {STEPS.map((label, index) => (
          <li key={label} className="flex flex-1 items-center gap-2">
            <span
              className={`grid size-6 shrink-0 place-items-center rounded-full text-[11px] font-semibold ${
                index < step
                  ? "bg-brand-600 text-white"
                  : index === step
                    ? "bg-brand-600/15 text-brand-700 ring-2 ring-brand-600 dark:text-brand-300"
                    : "bg-[rgb(var(--surface-3))] text-[rgb(var(--text-muted))]"
              }`}
            >
              {index < step ? "✓" : index + 1}
            </span>
            <span className={`hidden text-xs sm:block ${index === step ? "font-semibold" : "text-[rgb(var(--text-muted))]"}`}>{label}</span>
            {index < STEPS.length - 1 && <span className="h-px flex-1 bg-[rgb(var(--border))]" />}
          </li>
        ))}
      </ol>

      <Card className="mt-6 p-6">
        {/* ---------------------------------------------------------- step 1 */}
        {step === 0 && (
          <div className="space-y-4">
            <h2 className="font-semibold">Website information</h2>
            <Field label="Website name">
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Acme Studio" maxLength={160} autoFocus />
            </Field>
            <Field label="Slug" hint="Used for local preview URLs: /s/<slug>">
              <Input
                value={slug}
                onChange={(e) => {
                  setSlugTouched(true);
                  setSlug(slugify(e.target.value));
                }}
                placeholder="acme-studio"
                maxLength={63}
              />
            </Field>
            <Field label="Category">
              <Select value={category} onChange={(e) => setCategory(e.target.value)}>
                {CATEGORIES.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Description (optional)">
              <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} maxLength={1000} placeholder="What is this website about?" />
            </Field>
          </div>
        )}

        {/* ---------------------------------------------------------- step 2 */}
        {step === 1 && (
          <div>
            <h2 className="font-semibold">Choose a theme</h2>
            <p className="mt-1 text-sm text-[rgb(var(--text-muted))]">
              Themes install a complete starter website. You can switch later — edited pages are never overwritten.
            </p>
            {themes === null && (
              <div className="mt-6 flex items-center gap-2 text-sm text-[rgb(var(--text-muted))]">
                <Spinner className="size-4" /> Loading theme catalog…
              </div>
            )}
            {themes !== null && themes.length === 0 && (
              <p className="mt-6 text-sm text-red-500">No themes are available on this server.</p>
            )}
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {(themes ?? []).map((theme) => (
                <button
                  key={theme.slug}
                  onClick={() => selectTheme(theme.slug)}
                  className={`rounded-xl border p-4 text-left transition-colors ${
                    selectedTheme === theme.slug
                      ? "border-brand-600 bg-brand-600/5 ring-2 ring-brand-600/30"
                      : "border-[rgb(var(--border))] hover:bg-[rgb(var(--surface-3))]"
                  }`}
                  aria-pressed={selectedTheme === theme.slug}
                >
                  <div
                    className="mb-3 h-24 rounded-lg"
                    style={{
                      background: theme.previewImage
                        ? `center/cover no-repeat url(${theme.previewImage})`
                        : "linear-gradient(135deg, oklch(0.55 0.15 255), oklch(0.35 0.1 220))",
                    }}
                    role="img"
                    aria-label={`${theme.name} preview`}
                  />
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">{theme.name}</span>
                    <Badge tone="blue">{theme.category}</Badge>
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-[rgb(var(--text-muted))]">{theme.description}</p>
                  <p className="mt-2 text-[11px] text-[rgb(var(--text-muted))]">
                    {theme.pageCount} pages · v{theme.version}
                  </p>
                </button>
              ))}
            </div>

            {themeLoading && (
              <div className="mt-4 flex items-center gap-2 text-sm text-[rgb(var(--text-muted))]">
                <Spinner className="size-4" /> Loading theme details…
              </div>
            )}
            {themeDetail && !themeLoading && (
              <div className="mt-4 rounded-xl border border-[rgb(var(--border))] bg-[rgb(var(--surface-2))] p-4">
                <p className="text-sm font-semibold">{themeDetail.name} includes:</p>
                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {themeDetail.pages.map((page) => (
                    <li key={page.slug}>
                      <Badge>{page.slug === "/" ? "Home" : page.slug.slice(1)}</Badge>
                    </li>
                  ))}
                </ul>
                {themeDetail.capabilities && (
                  <p className="mt-3 text-xs text-[rgb(var(--text-muted))]">
                    Capabilities: {Object.entries(themeDetail.capabilities).filter(([, on]) => on).map(([key]) => key).join(", ") || "none extra"}
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {/* ---------------------------------------------------------- step 3 */}
        {step === 2 && (
          <div className="space-y-4">
            <h2 className="font-semibold">Brand customization</h2>
            <p className="text-sm text-[rgb(var(--text-muted))]">
              These defaults are saved with the site and can be changed anytime in Global Styles.
            </p>
            <Field label="Brand name">
              <Input value={brandName} onChange={(e) => setBrandName(e.target.value)} placeholder={name || "Your brand"} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Primary color">
                <div className="flex items-center gap-2">
                  <input type="color" value={primaryColor} onChange={(e) => setPrimaryColor(e.target.value)} className="h-9 w-12 cursor-pointer rounded border border-[rgb(var(--border))] bg-transparent" />
                  <Input value={primaryColor} onChange={(e) => setPrimaryColor(e.target.value)} className="font-mono" />
                </div>
              </Field>
              <Field label="Secondary color">
                <div className="flex items-center gap-2">
                  <input type="color" value={secondaryColor} onChange={(e) => setSecondaryColor(e.target.value)} className="h-9 w-12 cursor-pointer rounded border border-[rgb(var(--border))] bg-transparent" />
                  <Input value={secondaryColor} onChange={(e) => setSecondaryColor(e.target.value)} className="font-mono" />
                </div>
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Heading font (optional)" hint='CSS family, e.g. "Georgia, serif"'>
                <Input value={headingFont} onChange={(e) => setHeadingFont(e.target.value)} placeholder="Theme default" />
              </Field>
              <Field label="Body font (optional)">
                <Input value={bodyFont} onChange={(e) => setBodyFont(e.target.value)} placeholder="Theme default" />
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Contact email">
                <Input type="email" value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} placeholder="hello@example.com" />
              </Field>
              <Field label="Contact phone">
                <Input value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} placeholder="+1 555 0100" />
              </Field>
            </div>
          </div>
        )}

        {/* ---------------------------------------------------------- step 4 */}
        {step === 3 && (
          <div className="space-y-4">
            <h2 className="font-semibold">Review and create</h2>
            <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-[rgb(var(--text-muted))]">Name</dt>
                <dd className="font-medium">{name}</dd>
              </div>
              <div>
                <dt className="text-[rgb(var(--text-muted))]">Slug</dt>
                <dd className="font-mono">/{slug}</dd>
              </div>
              <div>
                <dt className="text-[rgb(var(--text-muted))]">Category</dt>
                <dd className="font-medium capitalize">{category}</dd>
              </div>
              <div>
                <dt className="text-[rgb(var(--text-muted))]">Theme</dt>
                <dd className="font-medium">{themeDetail?.name ?? selectedTheme}</dd>
              </div>
              <div>
                <dt className="text-[rgb(var(--text-muted))]">Brand colors</dt>
                <dd className="flex items-center gap-2 font-medium">
                  <span className="size-3.5 rounded-full border border-[rgb(var(--border))]" style={{ background: primaryColor }} />
                  <span className="size-3.5 rounded-full border border-[rgb(var(--border))]" style={{ background: secondaryColor }} />
                </dd>
              </div>
              {themeDetail && (
                <div>
                  <dt className="text-[rgb(var(--text-muted))]">Pages that will be created</dt>
                  <dd className="font-medium">{themeDetail.pages.map((p) => p.slug).join(", ")}</dd>
                </div>
              )}
            </dl>

            {createError && (
              <div className="rounded-lg border border-red-400/40 bg-red-500/10 px-4 py-3 text-sm text-red-600 dark:text-red-400" role="alert">
                {createError}
              </div>
            )}

            {creating && (
              <div className="flex items-center gap-2 rounded-lg border border-[rgb(var(--border))] bg-[rgb(var(--surface-2))] px-4 py-3 text-sm">
                <Spinner className="size-4 text-brand-600" />
                {createdSite ? "Finishing setup…" : "Creating website and installing theme…"}
              </div>
            )}
          </div>
        )}

        {/* ---------------------------------------------------------- step 5 */}
        {step === 4 && createdSite && (
          <div className="space-y-3 text-sm">
            <h2 className="font-semibold">Website ready</h2>
            <p>
              <strong>{createdSite.name}</strong> was created with the {themeDetail?.name ?? selectedTheme} theme. Opening the
              builder…
            </p>
            <div className="flex gap-2 pt-2">
              <Button onClick={() => router.push(`/sites/${createdSite.id}/pages`)}>Go to pages</Button>
            </div>
          </div>
        )}

        {/* navigation */}
        <div className="mt-8 flex items-center justify-between border-t border-[rgb(var(--border))] pt-5">
          <Button variant="ghost" onClick={() => (step === 0 ? router.push("/sites") : setStep(step - 1))} disabled={creating}>
            {step === 0 ? "Cancel" : "Back"}
          </Button>
          {step < 3 && (
            <Button variant="primary" disabled={!canContinue} onClick={() => setStep(step + 1)}>
              Continue
            </Button>
          )}
          {step === 3 && (
            <Button variant="primary" loading={creating} disabled={!activeOrganization || !selectedTheme} onClick={create}>
              Create website
            </Button>
          )}
        </div>
      </Card>
    </div>
  );
}