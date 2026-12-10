"use client";

import { useParams } from "next/navigation";
import { BuilderRoute } from "@/components/builder/builder-route";

export default function PageBuilderRoute() {
  const params = useParams<{ siteId: string; pageId: string }>();
  return <BuilderRoute scope={{ kind: "page", pageId: params.pageId }} />;
}