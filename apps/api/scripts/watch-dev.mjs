#!/usr/bin/env node
/**
 * Development watcher for the API.
 *
 * 1. compiles `src/**` to `dist` with tsc (fast incremental emit, no type-fail blocking)
 * 2. runs `node dist/index.js` and restarts it whenever dist changes
 *
 * Package sources are expected to be built once with `pnpm build`; run
 * `pnpm --filter './packages/*' dev` in another terminal for package changes.
 */
import { spawn } from "node:child_process";
import { watch } from "node:fs";

const tsc = spawn("npx", ["tsc", "-p", "tsconfig.build.json", "--watch", "--preserveWatchOutput"], {
  stdio: "inherit",
  shell: true,
});

let child = null;
let timer = null;

function start() {
  child = spawn(process.execPath, ["dist/main.js"], { stdio: "inherit" });
  child.on("exit", (code) => {
    if (code && code !== 0) console.error(`[dev] API exited with code ${code}`);
  });
}

function restart() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (child && !child.killed) child.kill();
    start();
  }, 400);
}

watch("dist", { recursive: true }, (_event, file) => {
  if (file && file.endsWith(".js")) restart();
});

start();

process.on("SIGINT", () => {
  child?.kill();
  tsc.kill();
  process.exit(0);
});
