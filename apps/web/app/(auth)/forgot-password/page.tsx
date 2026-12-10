"use client";

import { useState } from "react";
import Link from "next/link";
import { Button, Field, Input } from "@/components/ui";
import { api } from "@/lib/api";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.post("/auth/password/forgot", { email });
      setSent(true);
    } catch (err: any) {
      setError(err?.message ?? "Request failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <h2 className="text-xl font-semibold tracking-tight">Reset your password</h2>
      <p className="mt-1 text-sm text-[rgb(var(--text-muted))]">
        We will email you a link to choose a new password.
      </p>

      {sent ? (
        <div className="mt-6 rounded-lg border border-emerald-400/40 bg-emerald-500/10 px-4 py-3 text-sm">
          If an account exists for <strong>{email}</strong>, a reset link is on its way. Check your inbox.
          <div className="mt-3">
            <Link href="/login" className="font-medium text-brand-600 hover:underline dark:text-brand-300">
              Back to sign in
            </Link>
          </div>
        </div>
      ) : (
        <form onSubmit={submit} className="mt-6 space-y-4">
          {error && (
            <div className="rounded-lg border border-red-400/40 bg-red-500/10 px-3 py-2 text-sm text-red-600 dark:text-red-400" role="alert">
              {error}
            </div>
          )}
          <Field label="Email">
            <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" />
          </Field>
          <Button type="submit" variant="primary" loading={busy} className="w-full">
            Send reset link
          </Button>
          <p className="text-center text-sm text-[rgb(var(--text-muted))]">
            <Link href="/login" className="font-medium text-brand-600 hover:underline dark:text-brand-300">
              Back to sign in
            </Link>
          </p>
        </form>
      )}
    </div>
  );
}