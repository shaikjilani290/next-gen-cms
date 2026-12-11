"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";
import type { Site } from "@/lib/types";
import { toggleTheme } from "@/app/providers";
import { Spinner } from "@/components/ui";

/* ------------------------------------------------------------------ icons */

function Icon({ path, className = "size-[18px]" }: { path: string; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={path} />
    </svg>
  );
}

const ICONS = {
  home: "M3 10.5 12 3l9 7.5M5 9.5V21h14V9.5",
  sites: "M3 21h18M5 21V7l7-4 7 4v14M9 9h1m4 0h1M9 13h1m4 0h1M9 17h1m4 0h1",
  pages: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6zM14 2v6h6",
  header: "M3 5h18v4H3zM5 13h14M5 17h9",
  footer: "M3 15h18v4H3zM5 11h14M5 7h9",
  components: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  forms: "M9 2h6a2 2 0 0 1 2 2h1a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h1a2 2 0 0 1 2-2zM9 12h6M9 16h4M10 2v2h4V2",
  collections: "M4 6c0-1.66 3.58-3 8-3s8 1.34 8 3-3.58 3-8 3-8-1.34-8-3zM4 6v12c0 1.66 3.58 3 8 3s8-1.34 8-3V6M4 12c0 1.66 3.58 3 8 3s8-1.34 8-3",
  styles: "M12 3s6 6.2 6 10.4A6 6 0 0 1 6 13.4C6 9.2 12 3 12 3z",
  themes: "M12 2a10 10 0 1 0 0 20c.9 0 1.6-.7 1.6-1.6 0-.4-.2-.8-.4-1.1-.3-.3-.4-.7-.4-1.1 0-.9.7-1.6 1.6-1.6h1.9A5.1 5.1 0 0 0 22 10.4C22 5.7 17.5 2 12 2z",
  media: "M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5zm5 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm-4 10 5-5 3 3 4-5 3 4",
  settings: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2v.2a2 2 0 1 1-4 0v-.1A1.7 1.7 0 0 0 7 19.4a1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0-1.2-2.9H1a2 2 0 1 1 0-4h.1A1.7 1.7 0 0 0 2.6 7a1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3h.1A1.7 1.7 0 0 0 8 1.6v-.2a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5h.1a1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9v.1a1.7 1.7 0 0 0 1.5 1h.2a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
  team: "M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75",
  billing: "M2 7h20v10H2zM2 11h20M6 15h2",
  search: "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.35-4.35",
  chevronLeft: "M15 18l-6-6 6-6",
  chevronDown: "M6 9l6 6 6-6",
  sun: "M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 1v2m0 18v2M4.2 4.2l1.4 1.4m12.8 12.8 1.4 1.4M1 12h2m18 0h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4",
  moon: "M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z",
  logout: "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9",
  plus: "M12 5v14M5 12h14",
  external: "M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14 21 3",
};

/* ------------------------------------------------------------ site switcher */

function SiteSwitcher({ siteId }: { siteId?: string | null }) {
  const { activeOrganization } = useSession();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [sites, setSites] = useState<Site[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open || !activeOrganization) return;
    setLoading(true);
    api
      .get(`/organizations/${activeOrganization.id}/sites`)
      .then((json) => setSites(json.items ?? []))
      .catch(() => setSites([]))
      .finally(() => setLoading(false));
  }, [open, activeOrganization]);

  const current = sites.find((s) => s.id === siteId);

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex max-w-56 items-center gap-2 rounded-lg border border-[rgb(var(--border))] bg-[rgb(var(--surface))] px-2.5 py-1.5 text-sm hover:bg-[rgb(var(--surface-3))]"
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span className="truncate font-medium">{current ? current.name : "All websites"}</span>
        <Icon path={ICONS.chevronDown} className="size-3.5 shrink-0 text-[rgb(var(--text-muted))]" />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="surface absolute left-0 z-20 mt-1.5 w-72 rounded-xl border p-1.5 shadow-xl" role="listbox">
            {loading && (
              <div className="flex items-center gap-2 px-3 py-2 text-sm text-[rgb(var(--text-muted))]">
                <Spinner className="size-4" /> Loading…
              </div>
            )}
            {!loading && (
              <button
                className="w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-[rgb(var(--surface-3))]"
                onClick={() => {
                  setOpen(false);
                  router.push("/sites");
                }}
              >
                All websites
              </button>
            )}
            {!loading &&
              sites.map((site) => (
                <button
                  key={site.id}
                  className={`w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-[rgb(var(--surface-3))] ${site.id === siteId ? "bg-[rgb(var(--surface-3))] font-medium" : ""}`}
                  onClick={() => {
                    setOpen(false);
                    router.push(`/sites/${site.id}/pages`);
                  }}
                >
                  <span className="block truncate">{site.name}</span>
                  <span className="block truncate text-xs text-[rgb(var(--text-muted))]">/{site.slug}</span>
                </button>
              ))}
            <div className="my-1 border-t border-[rgb(var(--border))]" />
            <button
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-brand-600 hover:bg-[rgb(var(--surface-3))] dark:text-brand-300"
              onClick={() => {
                setOpen(false);
                router.push("/sites/new");
              }}
            >
              <Icon path={ICONS.plus} className="size-4" /> New website
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/* ---------------------------------------------------------- command palette */

function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const { activeOrganization } = useSession();
  const [query, setQuery] = useState("");
  const [sites, setSites] = useState<Site[]>([]);

  useEffect(() => {
    if (!open || !activeOrganization) return;
    api
      .get(`/organizations/${activeOrganization.id}/sites`)
      .then((json) => setSites(json.items ?? []))
      .catch(() => setSites([]));
  }, [open, activeOrganization]);

  const actions = useMemo(() => {
    const base = [
      { label: "Go to overview", href: "/", icon: ICONS.home },
      { label: "My websites", href: "/sites", icon: ICONS.sites },
      { label: "Create website", href: "/sites/new", icon: ICONS.plus },
      { label: "Account settings", href: "/account", icon: ICONS.settings },
    ];
    for (const site of sites) {
      base.push({ label: `Pages — ${site.name}`, href: `/sites/${site.id}/pages`, icon: ICONS.pages });
      base.push({ label: `Header builder — ${site.name}`, href: `/sites/${site.id}/builder/header`, icon: ICONS.header });
      base.push({ label: `Footer builder — ${site.name}`, href: `/sites/${site.id}/builder/footer`, icon: ICONS.footer });
      base.push({ label: `Components — ${site.name}`, href: `/sites/${site.id}/components`, icon: ICONS.components });
      base.push({ label: `Forms — ${site.name}`, href: `/sites/${site.id}/forms`, icon: ICONS.forms });
      base.push({ label: `Collections — ${site.name}`, href: `/sites/${site.id}/collections`, icon: ICONS.collections });
      base.push({ label: `Global styles — ${site.name}`, href: `/sites/${site.id}/styles`, icon: ICONS.styles });
      base.push({ label: `Themes — ${site.name}`, href: `/sites/${site.id}/themes`, icon: ICONS.themes });
      base.push({ label: `Media — ${site.name}`, href: `/sites/${site.id}/media`, icon: ICONS.media });
      base.push({ label: `Settings — ${site.name}`, href: `/sites/${site.id}`, icon: ICONS.settings });
    }
    return base;
  }, [sites]);

  const filtered = actions.filter((action) => action.label.toLowerCase().includes(query.toLowerCase())).slice(0, 12);

  useEffect(() => {
    if (open) setQuery("");
  }, [open]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-[80] flex items-start justify-center bg-black/40 pt-[14vh]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-enter surface w-full max-w-lg rounded-xl border shadow-2xl">
        <div className="flex items-center gap-2 border-b border-[rgb(var(--border))] px-4 py-3">
          <Icon path={ICONS.search} className="size-4 text-[rgb(var(--text-muted))]" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && filtered[0]) {
                router.push(filtered[0].href);
                onClose();
              }
              if (e.key === "Escape") onClose();
            }}
            placeholder="Search pages, sites and actions…"
            className="w-full bg-transparent text-sm outline-none placeholder:text-[rgb(var(--text-muted))]"
          />
          <kbd className="rounded border border-[rgb(var(--border))] px-1.5 py-0.5 text-[10px] text-[rgb(var(--text-muted))]">esc</kbd>
        </div>
        <div className="max-h-80 overflow-y-auto scrollbar-thin p-1.5">
          {filtered.length === 0 && <p className="px-3 py-6 text-center text-sm text-[rgb(var(--text-muted))]">No matches</p>}
          {filtered.map((action, index) => (
            <button
              key={action.href + index}
              className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm hover:bg-[rgb(var(--surface-3))]"
              onClick={() => {
                router.push(action.href);
                onClose();
              }}
            >
              <Icon path={action.icon} className="size-4 text-[rgb(var(--text-muted))]" />
              {action.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------- shell */

export function DashboardShell({ children, siteId }: { children: React.ReactNode; siteId?: string | null }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, organizations, activeOrganization, switchOrganization, logout } = useSession();
  const [collapsed, setCollapsed] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [orgOpen, setOrgOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [dark, setDark] = useState(false);

  useEffect(() => {
    setDark(document.documentElement.classList.contains("dark"));
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const inSite = pathname.startsWith("/sites/");
  const nav = [
    { href: "/", label: "Overview", icon: ICONS.home, active: pathname === "/" },
    { href: "/sites", label: "Websites", icon: ICONS.sites, active: pathname === "/sites" || pathname === "/sites/new" },
  ];
  const siteNav = inSite && siteId
    ? [
        { href: `/sites/${siteId}/pages`, label: "Pages", icon: ICONS.pages },
        { href: `/sites/${siteId}/builder/header`, label: "Header", icon: ICONS.header },
        { href: `/sites/${siteId}/builder/footer`, label: "Footer", icon: ICONS.footer },
        { href: `/sites/${siteId}/components`, label: "Components", icon: ICONS.components },
        { href: `/sites/${siteId}/forms`, label: "Forms", icon: ICONS.forms },
        { href: `/sites/${siteId}/collections`, label: "Collections", icon: ICONS.collections },
        { href: `/sites/${siteId}/styles`, label: "Global styles", icon: ICONS.styles },
        { href: `/sites/${siteId}/themes`, label: "Theme", icon: ICONS.themes },
        { href: `/sites/${siteId}/media`, label: "Media", icon: ICONS.media },
        { href: `/sites/${siteId}`, label: "Settings", icon: ICONS.settings },
      ]
    : [];

  return (
    <div className="flex min-h-dvh">
      <aside
        className={`surface sticky top-0 flex h-dvh shrink-0 flex-col border-r transition-[width] duration-200 ${collapsed ? "w-16" : "w-60"}`}
      >
        <div className={`flex h-14 items-center gap-2.5 border-b border-[rgb(var(--border))] px-4 ${collapsed ? "justify-center px-0" : ""}`}>
          <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-600 text-sm font-bold text-white">Y</div>
          {!collapsed && <span className="truncate text-sm font-semibold tracking-tight">YourCMS</span>}
        </div>

        <nav className="flex-1 overflow-y-auto scrollbar-thin p-2.5" aria-label="Main">
          {!collapsed && <p className="px-2 pb-1.5 pt-1 text-[11px] font-semibold uppercase tracking-wider text-[rgb(var(--text-muted))]">Platform</p>}
          {nav.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              title={item.label}
              className={`mb-0.5 flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors ${
                item.active ? "bg-brand-600/10 font-medium text-brand-700 dark:text-brand-300" : "text-[rgb(var(--text-muted))] hover:bg-[rgb(var(--surface-3))] hover:text-[rgb(var(--text))]"
              } ${collapsed ? "justify-center px-0" : ""}`}
            >
              <Icon path={item.icon} />
              {!collapsed && item.label}
            </Link>
          ))}

          {siteNav.length > 0 && (
            <>
              {!collapsed && (
                <p className="px-2 pb-1.5 pt-4 text-[11px] font-semibold uppercase tracking-wider text-[rgb(var(--text-muted))]">Website</p>
              )}
              {collapsed && <div className="mx-2 my-3 border-t border-[rgb(var(--border))]" />}
              {siteNav.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    title={item.label}
                    className={`mb-0.5 flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors ${
                      active ? "bg-brand-600/10 font-medium text-brand-700 dark:text-brand-300" : "text-[rgb(var(--text-muted))] hover:bg-[rgb(var(--surface-3))] hover:text-[rgb(var(--text))]"
                    } ${collapsed ? "justify-center px-0" : ""}`}
                  >
                    <Icon path={item.icon} />
                    {!collapsed && item.label}
                  </Link>
                );
              })}
            </>
          )}
        </nav>

        <div className="border-t border-[rgb(var(--border))] p-2.5">
          <button
            onClick={() => setCollapsed((v) => !v)}
            className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-[rgb(var(--text-muted))] hover:bg-[rgb(var(--surface-3))] ${collapsed ? "justify-center px-0" : ""}`}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            <Icon path={ICONS.chevronLeft} className={`size-[18px] transition-transform ${collapsed ? "rotate-180" : ""}`} />
            {!collapsed && "Collapse"}
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="surface sticky top-0 z-30 flex h-14 items-center gap-3 border-b px-4">
          <SiteSwitcher siteId={siteId} />

          <button
            onClick={() => setPaletteOpen(true)}
            className="hidden items-center gap-2 rounded-lg border border-[rgb(var(--border))] bg-[rgb(var(--surface-2))] px-3 py-1.5 text-sm text-[rgb(var(--text-muted))] hover:bg-[rgb(var(--surface-3))] sm:flex"
          >
            <Icon path={ICONS.search} className="size-4" />
            Search…
            <kbd className="ml-4 rounded border border-[rgb(var(--border))] px-1.5 py-0.5 text-[10px]">⌘K</kbd>
          </button>

          <div className="ml-auto flex items-center gap-1.5">
            <div className="relative">
              <button
                onClick={() => setOrgOpen((v) => !v)}
                className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm hover:bg-[rgb(var(--surface-3))]"
                aria-haspopup="listbox"
                aria-expanded={orgOpen}
              >
                <span className="grid size-6 place-items-center rounded-md bg-brand-600/15 text-[11px] font-bold text-brand-700 dark:text-brand-300">
                  {(activeOrganization?.name ?? "?").slice(0, 1).toUpperCase()}
                </span>
                <span className="hidden max-w-36 truncate font-medium md:block">{activeOrganization?.name ?? "No organization"}</span>
                <Icon path={ICONS.chevronDown} className="size-3.5 text-[rgb(var(--text-muted))]" />
              </button>
              {orgOpen && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setOrgOpen(false)} />
                  <div className="surface absolute right-0 z-20 mt-1.5 w-64 rounded-xl border p-1.5 shadow-xl" role="listbox">
                    <p className="px-3 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wider text-[rgb(var(--text-muted))]">Organizations</p>
                    {organizations.map((org) => (
                      <button
                        key={org.id}
                        className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm hover:bg-[rgb(var(--surface-3))] ${org.id === activeOrganization?.id ? "font-medium" : ""}`}
                        onClick={async () => {
                          setOrgOpen(false);
                          if (org.id !== activeOrganization?.id) await switchOrganization(org.id);
                        }}
                      >
                        <span className="truncate">{org.name}</span>
                        <span className="ml-2 shrink-0 text-[11px] text-[rgb(var(--text-muted))]">{org.role}</span>
                      </button>
                    ))}
                    {organizations.length === 0 && <p className="px-3 py-2 text-sm text-[rgb(var(--text-muted))]">No organizations yet</p>}
                  </div>
                </>
              )}
            </div>

            <button
              onClick={() => {
                const nowDark = toggleTheme();
                setDark(nowDark);
              }}
              className="rounded-lg p-2 text-[rgb(var(--text-muted))] hover:bg-[rgb(var(--surface-3))] hover:text-[rgb(var(--text))]"
              aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
            >
              <Icon path={dark ? ICONS.sun : ICONS.moon} className="size-[18px]" />
            </button>

            <div className="relative">
              <button
                onClick={() => setProfileOpen((v) => !v)}
                className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-[rgb(var(--surface-3))]"
                aria-haspopup="menu"
                aria-expanded={profileOpen}
              >
                <span className="grid size-7 place-items-center rounded-full bg-brand-600 text-xs font-bold text-white">
                  {(user?.name ?? user?.email ?? "?").slice(0, 1).toUpperCase()}
                </span>
              </button>
              {profileOpen && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setProfileOpen(false)} />
                  <div className="surface absolute right-0 z-20 mt-1.5 w-56 rounded-xl border p-1.5 shadow-xl" role="menu">
                    <div className="px-3 py-2">
                      <p className="truncate text-sm font-medium">{user?.name}</p>
                      <p className="truncate text-xs text-[rgb(var(--text-muted))]">{user?.email}</p>
                    </div>
                    <div className="my-1 border-t border-[rgb(var(--border))]" />
                    <button
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-[rgb(var(--surface-3))]"
                      onClick={() => {
                        setProfileOpen(false);
                        router.push("/account");
                      }}
                    >
                      <Icon path={ICONS.settings} className="size-4" /> Account settings
                    </button>
                    <button
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-red-600 hover:bg-red-500/10 dark:text-red-400"
                      onClick={async () => {
                        setProfileOpen(false);
                        await logout();
                        router.replace("/login");
                      }}
                    >
                      <Icon path={ICONS.logout} className="size-4" /> Sign out
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        <main className="min-w-0 flex-1">{children}</main>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}