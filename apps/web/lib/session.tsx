"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { api, bootstrapSession, setAccessToken } from "./api";
import type { MeResponse, OrganizationSummary, PublicUser } from "./types";

interface SessionState {
  user: PublicUser | null;
  organizations: OrganizationSummary[];
  activeOrganization: OrganizationSummary | null;
  loading: boolean;
  login: (email: string, password: string, rememberMe?: boolean) => Promise<void>;
  register: (input: { email: string; name: string; password: string }) => Promise<void>;
  logout: () => Promise<void>;
  switchOrganization: (organizationId: string) => Promise<void>;
  refreshMe: () => Promise<void>;
}

const SessionContext = createContext<SessionState | null>(null);

const ACTIVE_ORG_KEY = "yourcms.activeOrganizationId";

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [organizations, setOrganizations] = useState<OrganizationSummary[]>([]);
  const [activeOrganizationId, setActiveOrganizationId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const bootstrapped = useRef(false);

  const loadMe = useCallback(async () => {
    const me = (await api.get("/auth/me")) as MeResponse;
    setUser(me);
    const orgs = me.organizations ?? [];
    setOrganizations(orgs);
    const stored = typeof window !== "undefined" ? window.localStorage.getItem(ACTIVE_ORG_KEY) : null;
    const active = orgs.find((o) => o.id === stored) ?? orgs.find((o) => o.isActive) ?? orgs[0] ?? null;
    setActiveOrganizationId(active?.id ?? null);
    if (active && typeof window !== "undefined") window.localStorage.setItem(ACTIVE_ORG_KEY, active.id);
  }, []);

  useEffect(() => {
    if (bootstrapped.current) return;
    bootstrapped.current = true;
    (async () => {
      try {
        const restored = await bootstrapSession();
        if (restored) await loadMe();
      } catch {
        // No session — stay logged out.
      } finally {
        setLoading(false);
      }
    })();
  }, [loadMe]);

  const login = useCallback(
    async (email: string, password: string, rememberMe = false) => {
      const result = await api.post("/auth/login", { email, password, rememberMe });
      setAccessToken(result.accessToken);
      setUser(result.user);
      await loadMe();
    },
    [loadMe],
  );

  const register = useCallback(
    async (input: { email: string; name: string; password: string }) => {
      const result = await api.post("/auth/register", input);
      setAccessToken(result.accessToken);
      setUser(result.user);
      await loadMe();
    },
    [loadMe],
  );

  const logout = useCallback(async () => {
    try {
      await api.post("/auth/logout", {});
    } catch {
      // Best effort — clear local session regardless.
    }
    setAccessToken(null);
    setUser(null);
    setOrganizations([]);
    setActiveOrganizationId(null);
    if (typeof window !== "undefined") window.localStorage.removeItem(ACTIVE_ORG_KEY);
  }, []);

  const switchOrganization = useCallback(
    async (organizationId: string) => {
      await api.post("/auth/switch-organization", { organizationId });
      setActiveOrganizationId(organizationId);
      if (typeof window !== "undefined") window.localStorage.setItem(ACTIVE_ORG_KEY, organizationId);
      await loadMe();
    },
    [loadMe],
  );

  const value = useMemo<SessionState>(
    () => ({
      user,
      organizations,
      activeOrganization: organizations.find((o) => o.id === activeOrganizationId) ?? null,
      loading,
      login,
      register,
      logout,
      switchOrganization,
      refreshMe: loadMe,
    }),
    [user, organizations, activeOrganizationId, loading, login, register, logout, switchOrganization, loadMe],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionState {
  const context = useContext(SessionContext);
  if (!context) throw new Error("useSession must be used inside SessionProvider");
  return context;
}

export function useActiveOrganizationId(): string | null {
  const { activeOrganization } = useSession();
  return activeOrganization?.id ?? null;
}