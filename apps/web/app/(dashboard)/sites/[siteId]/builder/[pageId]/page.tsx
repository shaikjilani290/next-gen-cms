"use client";

import { useParams } from "next/navigation";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { BuilderApp } from "@/components/builder/builder";
import { useSession } from "@/lib/session";
import { Spinner } from "@/components/ui";

export default function BuilderRoute() {
  const params = useParams<{ siteId: string; pageId: string }>();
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

  return <BuilderApp siteId={params.siteId} pageId={params.pageId} />;
}