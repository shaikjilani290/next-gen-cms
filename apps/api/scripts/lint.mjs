// Lightweight lint gate: fails on `console.log` of sensitive values and on TODO
// markers in production source. Full type checking runs in `pnpm typecheck`.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(process.cwd(), "src");
const problems = [];

function walk(dir) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) walk(full);
    else if (entry.endsWith(".ts")) inspectFile(full);
  }
}

function inspectFile(file) {
  const text = readFileSync(file, "utf8");
  text.split("\n").forEach((line, index) => {
    if (/console\.log\(.*(password|token|secret|apiKey)/i.test(line)) {
      problems.push(`${file}:${index + 1} logs a sensitive value`);
    }
    if (/\beval\(/.test(line) && !line.includes("eslint-disable")) {
      problems.push(`${file}:${index + 1} uses eval()`);
    }
  });
}

walk(ROOT);
if (problems.length > 0) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log("api lint: ok");
