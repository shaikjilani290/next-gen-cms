"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";
import { Badge, Button, Card, Field, Input, Skeleton, formatDateTime, useToast } from "@/components/ui";

interface SessionRow {
  id: string;
  userAgent?: string | null;
  ipAddress?: string | null;
  rememberMe?: boolean;
  createdAt: string;
  lastUsedAt?: string | null;
  revoked: boolean;
  current: boolean;
}

export default function AccountPage() {
  const { user, refreshMe, organizations, activeOrganization } = useSession();
  const { push } = useToast();

  const [name, setName] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);

  const [sessions, setSessions] = useState<SessionRow[] | null>(null);

  useEffect(() => {
    if (user?.name) setName(user.name);
  }, [user?.name]);

  const loadSessions = useCallback(() => {
    api
      .get("/auth/sessions")
      .then(setSessions)
      .catch(() => setSessions([]));
  }, []);

  useEffect(loadSessions, [loadSessions]);

  async function saveProfile() {
    setSavingProfile(true);
    try {
      await api.post("/auth/profile", { name: name.trim() });
      await refreshMe();
      push("success", "Profile updated");
    } catch (err: any) {
      push("error", err?.message ?? "Update failed");
    } finally {
      setSavingProfile(false);
    }
  }

  async function changePassword() {
    setSavingPassword(true);
    try {
      await api.post("/auth/password/change", { currentPassword, newPassword });
      setCurrentPassword("");
      setNewPassword("");
      push("success", "Password changed. Other sessions may need to sign in again.");
      loadSessions();
    } catch (err: any) {
      push("error", err?.message ?? "Password change failed");
    } finally {
      setSavingPassword(false);
    }
  }

  async function revokeSession(id: string) {
    try {
      await api.post(`/auth/sessions/${id}/revoke`, { id });
      push("success", "Session revoked");
      loadSessions();
    } catch (err: any) {
      push("error", err?.message ?? "Revoke failed");
    }
  }

  async function resendVerification() {
    try {
      await api.post("/auth/email/resend", {});
      push("success", "Verification email sent");
    } catch (err: any) {
      push("error", err?.message ?? "Could not send verification email");
    }
  }

  return (
    <div className="mx-auto max-w-3xl px-6 py-8">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight">Account settings</h1>
        <p className="mt-1 text-sm text-[rgb(var(--text-muted))]">
          {user?.email} · role in {activeOrganization?.name ?? "organization"}: {activeOrganization?.role ?? "—"}
        </p>
      </div>

      <div className="space-y-6">
        <Card className="p-5">
          <h2 className="mb-4 font-semibold">Profile</h2>
          <div className="space-y-4">
            <Field label="Full name">
              <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
            </Field>
            <div className="flex items-center justify-between">
              <p className="text-xs text-[rgb(var(--text-muted))]">
                {user && (user as any).emailVerified === false ? (
                  <button onClick={resendVerification} className="font-medium text-brand-600 hover:underline dark:text-brand-300">
                    Email not verified — resend verification
                  </button>
                ) : (
                  "Email verified or verification not required in development."
                )}
              </p>
              <Button variant="primary" loading={savingProfile} disabled={name.trim().length < 2} onClick={saveProfile}>
                Save profile
              </Button>
            </div>
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="mb-4 font-semibold">Password</h2>
          <div className="space-y-4">
            <Field label="Current password">
              <Input type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} autoComplete="current-password" />
            </Field>
            <Field label="New password" hint="At least 10 characters with a number and a letter.">
              <Input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} autoComplete="new-password" minLength={10} />
            </Field>
            <div className="flex justify-end">
              <Button
                variant="primary"
                loading={savingPassword}
                disabled={!currentPassword || newPassword.length < 10}
                onClick={changePassword}
              >
                Change password
              </Button>
            </div>
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="mb-1 font-semibold">Active sessions</h2>
          <p className="mb-4 text-sm text-[rgb(var(--text-muted))]">Devices where you are signed in. Revoke anything you do not recognize.</p>
          {sessions === null && <Skeleton className="h-24" />}
          {sessions !== null && sessions.length === 0 && <p className="text-sm text-[rgb(var(--text-muted))]">No session data.</p>}
          <div className="space-y-2">
            {(sessions ?? []).map((session) => (
              <div key={session.id} className="flex items-center justify-between gap-3 rounded-lg border border-[rgb(var(--border))] px-3 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm">{session.userAgent ? session.userAgent.slice(0, 70) : "Unknown device"}</p>
                  <p className="text-xs text-[rgb(var(--text-muted))]">
                    {session.ipAddress ?? "—"} · started {formatDateTime(session.createdAt)} · last used {formatDateTime(session.lastUsedAt)}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {session.current && <Badge tone="green">This device</Badge>}
                  {!session.current && !session.revoked && (
                    <Button className="!px-2.5 !py-1 text-xs !text-red-600 dark:!text-red-400" onClick={() => revokeSession(session.id)}>
                      Revoke
                    </Button>
                  )}
                  {session.revoked && <Badge>revoked</Badge>}
                </div>
              </div>
            ))}
          </div>
        </Card>

        {organizations.length > 1 && (
          <Card className="p-5">
            <h2 className="mb-4 font-semibold">Organizations</h2>
            <div className="space-y-2">
              {organizations.map((org) => (
                <div key={org.id} className="flex items-center justify-between rounded-lg border border-[rgb(var(--border))] px-3 py-2.5">
                  <div>
                    <p className="text-sm font-medium">{org.name}</p>
                    <p className="text-xs text-[rgb(var(--text-muted))]">/{org.slug}</p>
                  </div>
                  <Badge tone={org.id === activeOrganization?.id ? "blue" : "neutral"}>
                    {org.role}
                    {org.id === activeOrganization?.id ? " · active" : ""}
                  </Badge>
                </div>
              ))}
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}