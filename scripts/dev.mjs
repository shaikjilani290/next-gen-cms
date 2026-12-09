#!/usr/bin/env node
/**
 * Starts every runnable app in watch mode (API now; web/worker emit their own logs).
 * `pnpm dev` from the repository root.
 */
import { spawn } from "node:child_process";

const targets = process.argv.slice(2);
const defaultTargets = process.env.YOURCMS_DEV_TARGETS ?? "api";
const selected = targets.length > 0 ? targets : defaultTargets.split(",");

const apps = {
  api: ["--filter", "@yourcms/api", "dev"],
  web: ["--filter", "@yourcms/web", "dev"],
  worker: ["--filter", "@yourcms/worker", "dev"],
};

const children = [];
for (const name of selected) {
  const args = apps[name];
  if (!args) {
    console.error(`[dev] unknown target "${name}" (api | web | worker)`);
    continue;
  }
  console.log(`[dev] starting ${name}`);
  children.push(spawn("pnpm", args, { stdio: "inherit", shell: true }));
}

process.on("SIGINT", () => {
  for (const c of children) c.kill();
  process.exit(0);
});
