"use client";

import { useParams } from "next/navigation";
import { BuilderRoute } from "@/components/builder/builder-route";

export default function ComponentBuilderRoute() {
  const params = useParams<{ siteId: string; componentId: string }>();
  return <BuilderRoute scope={{ kind: "component", componentId: params.componentId }} />;
}