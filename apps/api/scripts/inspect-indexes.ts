import "../src/load-env";
import "reflect-metadata";
import { getMetadataArgsStorage } from "typeorm";
import { ENTITIES } from "../src/entities";
import { writeFileSync } from "node:fs";

try {
  const storage = getMetadataArgsStorage();
  const out: string[] = [`indices=${storage.indices.length} uniques=${storage.uniques.length} entities=${ENTITIES.length}`];
  for (const index of storage.indices) {
    if (!index.name || !index.name.startsWith("uq_")) continue;
    out.push(`${index.name} target=${String((index.target as { name?: string })?.name)} columns=${JSON.stringify(index.columns)} unique=${String(index.unique)}`);
  }
  writeFileSync("indexes.diag.txt", out.join("\n"), "utf8");
} catch (error) {
  writeFileSync("indexes.diag.txt", String((error as Error).stack), "utf8");
}
