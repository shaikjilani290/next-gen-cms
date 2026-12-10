"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect } from "react";
import { BuilderApp } from "./builder";
import { useSession } from "@/lib/session";
import { Spinner } from "@/components/ui";
import type { BuilderScope } from "@/lib/types";

/**
 * Shared auth-guarded route wrapper for every builder scope:
 * page documents (`/builder/[pageId]`) and shared documents
 * (`/builder/header`, `/builder/footer`).
 */
export function BuilderRoute({ scope }: { scope: BuilderScope }) {
  const params = useParams<{ siteId: string }>();
  const { user, loading } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [loading, user, router]);

  if (loading || !user) {
    return (
      <div className="grid h-dvh place-items-center">
        <Spinner className="size-6 text-brand-600" />
      </div>
    );
  }

  return <BuilderApp siteId={params.siteId} scope={scope} />;
}