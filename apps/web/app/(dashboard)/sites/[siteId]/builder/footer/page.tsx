"use client";

import { BuilderRoute } from "@/components/builder/builder-route";

export default function FooterBuilderRoute() {
  return <BuilderRoute scope={{ kind: "document", documentKind: "footer" }} />;
}