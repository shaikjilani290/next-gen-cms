#!/usr/bin/env node
/**
 * Builds the workspace in dependency order: packages first (each consuming its
 * siblings' emitted .d.ts), then the apps.
 *
 *   node scripts/build.mjs            # everything
 *   node scripts/build.mjs packages   # packages only
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const only = process.argv[2];

const PACKAGES = [
  "config",
  "shared-types",
  "validation",
  "design-tokens",
  "block-registry",
  "theme-engine",
  "animation-engine",
  "plugin-sdk",
  "html-importer",
  "renderer",
];

function run(label, cwd, args) {
  process.stdout.write(`\n▶ ${label}\n`);
  const result = spawnSync("npx", args, { cwd, stdio: "inherit", shell: true });
  if (result.status !== 0) {
    console.error(`\n✖ ${label} failed (exit ${result.status})`);
    process.exit(result.status ?? 1);
  }
}

if (!only || only === "packages") {
  for (const pkg of PACKAGES) {
    const dir = join(root, "packages", pkg);
    if (!existsSync(dir)) continue;
    rmSync(join(dir, "dist"), { recursive: true, force: true });
    run(`@yourcms/${pkg}`, dir, ["tsc", "-p", "tsconfig.json"]);
  }
}

if (!only || only === "apps") {
  const api = join(root, "apps", "api");
  run("@yourcms/api", api, ["tsc", "-p", "tsconfig.build.json"]);

  const web = join(root, "apps", "web");
  if (existsSync(join(web, "package.json")) && readFileSync(join(web, "package.json"), "utf8").includes("next")) {
    run("@yourcms/web", web, ["next", "build"]);
  }
}

console.log("\n✔ build complete");
