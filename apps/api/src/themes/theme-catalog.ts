import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { loadThemesFromDirectory, type LoadedTheme, type ThemeLoadIssue } from "@yourcms/theme-engine";

/**
 * Reads the bundled `themes/` directory once at boot. Themes are pure JSON:
 * loading them executes no code. A broken theme is reported, never fatal.
 */
@Injectable()
export class ThemeCatalog implements OnModuleInit {
  private readonly logger = new Logger("ThemeCatalog");
  private themes: LoadedTheme[] = [];
  private issues: ThemeLoadIssue[] = [];

  async onModuleInit(): Promise<void> {
    await this.reload();
  }

  async reload(): Promise<void> {
    const root = this.rootDir();
    const result = await loadThemesFromDirectory(root);
    this.themes = result.themes;
    this.issues = result.issues;
    this.logger.log(`Loaded ${this.themes.length} bundled theme(s) from ${root}`);
    for (const issue of this.issues) {
      this.logger.warn(`Theme ${issue.id} skipped: ${issue.errors.join("; ")}`);
    }
  }

  /** Search upward for a themes folder so dev, build and tests all agree. */
  private rootDir(): string {
    let dir = resolve(process.cwd());
    for (let depth = 0; depth < 6; depth += 1) {
      const candidate = resolve(dir, "themes");
      if (existsSync(candidate)) return candidate;
      const parent = resolve(dir, "..");
      if (parent === dir) break;
      dir = parent;
    }
    return resolve(process.cwd(), "themes");
  }

  all(): LoadedTheme[] {
    return this.themes;
  }

  find(slug: string): LoadedTheme | undefined {
    return this.themes.find((theme) => theme.manifest.id === slug);
  }

  issuesList(): ThemeLoadIssue[] {
    return this.issues;
  }
}
