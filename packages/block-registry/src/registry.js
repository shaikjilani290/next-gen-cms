"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.blockRegistry = exports.BlockRegistry = void 0;
exports.buildDefaults = buildDefaults;
/**
 * Central block registry. Blocks from bundled plugins register here at boot;
 * the registry is shared by the API (validation hints) and the builder (palette,
 * inspectors). Lazy factory support keeps boot time flat.
 */
class BlockRegistry {
    blocks = new Map();
    register(block) {
        if (this.blocks.has(block.type)) {
            throw new Error(`Block type "${block.type}" is already registered`);
        }
        this.blocks.set(block.type, { ...block, version: block.version ?? 1 });
        return this;
    }
    has(type) {
        return this.blocks.has(type);
    }
    get(type) {
        return this.blocks.get(type);
    }
    all() {
        return [...this.blocks.values()];
    }
    byCategory(category) {
        return this.all().filter((block) => block.category === category);
    }
    /** Definitions map consumed by the shared validation pipeline. */
    definitions() {
        const map = new Map();
        for (const block of this.blocks.values()) {
            map.set(block.type, { type: block.type, version: block.version, propsSchema: block.schema });
        }
        return map;
    }
    /** Public palette data (no zod objects) safe to send to the builder UI. */
    palette() {
        return this.all().map((block) => ({
            type: block.type,
            version: block.version,
            label: block.label,
            description: block.description,
            category: block.category,
            icon: block.icon,
            tags: block.tags,
            container: block.container,
            props: block.props,
            requiresPlugins: block.requiresPlugins,
            singleton: block.singleton,
        }));
    }
    defaultsFor(type) {
        return this.get(type)?.defaults ?? {};
    }
}
exports.BlockRegistry = BlockRegistry;
exports.blockRegistry = new BlockRegistry();
function buildDefaults(fields) {
    const result = {};
    for (const field of fields) {
        if (field.default === undefined)
            continue;
        const segments = field.key.split(".");
        let cursor = result;
        segments.slice(0, -1).forEach((segment) => {
            if (typeof cursor[segment] !== "object" || cursor[segment] === null)
                cursor[segment] = {};
            cursor = cursor[segment];
        });
        cursor[segments[segments.length - 1]] = field.default;
    }
    return result;
}
//# sourceMappingURL=registry.js.map