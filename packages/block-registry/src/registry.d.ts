import type { BlockDefinition } from "@yourcms/validation";
export type BlockCategory = "layout" | "text" | "media" | "navigation" | "forms" | "dynamic" | "composite";
export interface BlockPropField {
    /** Dot path inside props, e.g. "heading.text" */
    key: string;
    label: string;
    type: "text" | "textarea" | "richtext" | "number" | "boolean" | "select" | "color" | "url" | "media" | "icon" | "collection" | "repeater" | "date" | "form";
    group: "content" | "data" | "behavior" | "style";
    default?: unknown;
    options?: {
        label: string;
        value: string;
    }[];
    min?: number;
    max?: number;
    step?: number;
    description?: string;
    placeholder?: string;
    itemFields?: BlockPropField[];
    maxItems?: number;
    /** Future-ready flagging for fields that vary per breakpoint. */
    responsive?: boolean;
}
export interface BlockMeta {
    type: string;
    version: number;
    label: string;
    description: string;
    category: BlockCategory;
    icon: string;
    tags: string[];
    /** Container blocks accept children. */
    container: boolean;
    /** Level-one frameworks the governance rules permit for bundled blocks. */
    allowedChildren?: string[];
    props: BlockPropField[];
    requiresPlugins?: string[];
    singleton?: boolean;
}
export interface RegisteredBlock extends BlockMeta {
    schema: BlockDefinition["propsSchema"];
    defaults: Record<string, unknown>;
    /** HTML snippet used by the importer/undo; never evaluated as user JS. */
    source: "builtin" | "plugin";
    pluginId?: string;
}
/**
 * Central block registry. Blocks from bundled plugins register here at boot;
 * the registry is shared by the API (validation hints) and the builder (palette,
 * inspectors). Lazy factory support keeps boot time flat.
 */
export declare class BlockRegistry {
    private readonly blocks;
    register(block: RegisteredBlock): this;
    has(type: string): boolean;
    get(type: string): RegisteredBlock | undefined;
    all(): RegisteredBlock[];
    byCategory(category: BlockCategory): RegisteredBlock[];
    /** Definitions map consumed by the shared validation pipeline. */
    definitions(): Map<string, BlockDefinition>;
    /** Public palette data (no zod objects) safe to send to the builder UI. */
    palette(): BlockMeta[];
    defaultsFor(type: string): Record<string, unknown>;
}
export declare const blockRegistry: BlockRegistry;
export declare function buildDefaults(fields: BlockPropField[]): Record<string, unknown>;
//# sourceMappingURL=registry.d.ts.map