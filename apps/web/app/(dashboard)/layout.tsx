"use client";

import { useParams, usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { DashboardShell } from "@/components/shell";
import { useSession } from "@/lib/session";
import { Spinner } from "@/components/ui";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, loading } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const params = useParams<{ siteId?: string }>();

  useEffect(() => {
    if (!loading && !user) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [loading, user, router, pathname]);

  if (loading) {
    return (
      <div className="grid min-h-dvh place-items-center">
        <Spinner className="size-6 text-brand-600" />
      </div>
    );
  }
  if (!user) return null;

  // The visual builder is a full-screen workspace with its own toolbar.
  if (pathname.includes("/builder/")) return <>{children}</>;

  return <DashboardShell siteId={params.siteId ?? null}>{children}</DashboardShell>;
}