"use client";

import { BuilderRoute } from "@/components/builder/builder-route";

export default function HeaderBuilderRoute() {
  return <BuilderRoute scope={{ kind: "document", documentKind: "header" }} />;
}