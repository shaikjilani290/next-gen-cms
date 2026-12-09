import { blockRegistry } from "./registry";

describe("block registry", () => {
  it("registers the bundled block catalogue", () => {
    const all = blockRegistry.all();
    expect(all.length).toBeGreaterThanOrEqual(30);
    const types = all.map((block) => block.type);
    expect(new Set(types).size).toBe(types.length);
  });

  it("covers every required category", () => {
    const categories = new Set(blockRegistry.all().map((block) => block.category));
    for (const category of ["layout", "text", "media", "navigation", "forms", "dynamic"]) {
      expect(categories.has(category as never)).toBe(true);
    }
  });

  it("validates default props for every block", () => {
    for (const block of blockRegistry.all()) {
      const result = block.schema.safeParse(block.defaults);
      if (!result.success) {
        throw new Error(`Defaults for "${block.type}" are invalid: ${result.error.message}`);
      }
    }
  });

  it("exposes palette metadata without zod internals", () => {
    const palette = blockRegistry.palette();
    expect(palette[0]).toHaveProperty("label");
    expect(JSON.stringify(palette)).not.toContain("_def");
  });
});
