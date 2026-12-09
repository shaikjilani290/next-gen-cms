import { baseTokens, withDarkPalette, mergeTokens } from "./defaults";
import { tokensToCss } from "./css";

describe("design tokens", () => {
  it("serialises every color to a custom property", () => {
    const css = tokensToCss(baseTokens);
    expect(css).toContain("--color-primary:");
    expect(css).toContain("--font-sans:");
    expect(css.startsWith(":root {"));
  });

  it("merges overrides per group", () => {
    const merged = mergeTokens(baseTokens, { colors: { primary: "#ff0000" } });
    expect(merged.colors.primary).toBe("#ff0000");
    expect(merged.colors.background).toBe(baseTokens.colors.background);
    expect(merged.typography).toEqual(baseTokens.typography);
  });

  it("produces a dark variant", () => {
    const dark = withDarkPalette(baseTokens);
    expect(dark.mode).toBe("dark");
    expect(dark.colors.background).not.toEqual(baseTokens.colors.background);
  });
});
