import { readFile, readdir, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parse as parseYaml } from "yaml";
import { themeManifestSchema, ThemeManifestInput } from "./manifest";

export interface LoadedTheme {
  manifest: ThemeManifestInput;
  source: "bundled" | "database" | "filesystem";
  path?: string;
}

export interface ThemeLoadIssue {
  id: string;
  path?: string;
  errors: string[];
}

const MANIFEST_FILES = ["theme.json", "theme.yaml", "theme.yml"];

async function readManifestFile(dir: string): Promise<{ raw: unknown; file: string } | null> {
  for (const candidate of MANIFEST_FILES) {
    const file = join(dir, candidate);
    try {
      const content = await readFile(file, "utf8");
      const raw = candidate.endsWith(".json") ? JSON.parse(content) : parseYaml(content);
      return { raw, file };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
      if (error instanceof SyntaxError) {
        throw new Error(`${candidate} is not valid JSON: ${error.message}`);
      }
      throw error;
    }
  }
  return null;
}

/**
 * Load themes from the repository `themes/` directory. A theme is a folder
 * containing theme.json (or theme.yaml) - no code is executed at load time.
 */
export async function loadThemesFromDirectory(
  rootDir: string,
): Promise<{ themes: LoadedTheme[]; issues: ThemeLoadIssue[] }> {
  const themes: LoadedTheme[] = [];
  const issues: ThemeLoadIssue[] = [];
  const root = resolve(rootDir);
  let entries: string[];
  try {
    entries = await readdir(root);
  } catch {
    return { themes, issues };
  }
  for (const entry of entries) {
    const dir = join(root, entry);
    const info = await stat(dir).catch(() => null);
    if (!info || !info.isDirectory()) continue;
    try {
      const found = await readManifestFile(dir);
      if (!found) continue;
      const parsed = themeManifestSchema.safeParse(found.raw);
      if (!parsed.success) {
        issues.push({
          id: entry,
          path: found.file,
          errors: parsed.error.issues.map((issue) => `${issue.path.join(".") || "$"}: ${issue.message}`),
        });
        continue;
      }
      if (parsed.data.id !== entry) {
        issues.push({
          id: entry,
          path: found.file,
          errors: [`Theme id "${parsed.data.id}" must match its folder name "${entry}"`],
        });
        continue;
      }
      themes.push({ manifest: parsed.data, source: "bundled", path: dir });
    } catch (error) {
      issues.push({ id: entry, errors: [(error as Error).message] });
    }
  }
  themes.sort((a, b) => a.manifest.name.localeCompare(b.manifest.name));
  return { themes, issues };
}

/** Validate a theme manifest received from a ZIP import or the marketplace. */
export function parseThemeManifest(raw: unknown): { ok: boolean; manifest?: ThemeManifestInput; errors: string[] } {
  const parsed = themeManifestSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map((issue) => `${issue.path.join(".") || "$"}: ${issue.message}`),
    };
  }
  return { ok: true, manifest: parsed.data, errors: [] };
}

