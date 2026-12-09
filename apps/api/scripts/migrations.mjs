#!/usr/bin/env node
/**
 * TypeORM migration runner (run | revert | create | status).
 * Uses the TypeORM CLI with the app data source so package path aliases
 * resolve through ts-node + tsconfig-paths.
 */
import { spawnSync } from "node:child_process";
import { readdirSync, existsSync } from "node:fs";
import { join } from "node:path";

const command = process.argv[2] ?? "run";
const extra = process.argv.slice(3);
const dir = join(process.cwd(), "src", "database", "migrations");

const args = [
  "--require",
  "ts-node/register",
  "--require",
  "tsconfig-paths/register",
  "./node_modules/typeorm/cli.js",
];

if (command === "create") {
  const name = extra[0];
  if (!name) {
    console.error("Usage: migrations.mjs create <name>");
    process.exit(1);
  }
  args.push("migration:create", join(dir, name));
  // TypeORM writes a .ts file itself; no datasource needed.
  run(args, false);
} else if (command === "status") {
  const files = existsSync(dir) ? readdirSync(dir).filter((file) => file.endsWith(".ts")) : [];
  console.log(`Migration files: ${files.length}`);
  for (const file of files) console.log(`  - ${file}`);
  args.push("migration:run", "-d", "./src/database/data-source.ts", "--dryRun", "--transaction", "each");
  run(args, true);
} else {
  if (command !== "run" && command !== "revert") {
    console.error(`Unknown command "${command}". Use run | revert | create | status.`);
    process.exit(1);
  }
  args.push(`migration:${command}`, "-d", "./src/database/data-source.ts", "--transaction", "each");
  if (extra.includes("--fake")) args.push("--fake");
  run(args, true);
}

function run(cliArgs, useDataSource) {
  const result = spawnSync("node", cliArgs, {
    cwd: process.cwd(),
    stdio: "inherit",
    env: { ...process.env, TS_NODE_TRANSPILE_ONLY: "1" },
    shell: false,
  });
  if (result.error) {
    console.error(result.error.message);
    process.exit(1);
  }
  process.exit(result.status ?? 1);
}

