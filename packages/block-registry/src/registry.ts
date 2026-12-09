import type { BlockDefinition } from "@yourcms/validation";

export type BlockCategory = "layout" | "text" | "media" | "navigation" | "forms" | "dynamic" | "composite";

export interface BlockPropField {
  /** Dot path inside props, e.g. "heading.text" */
  key: string;
  label: string;
  type: "text" | "textarea" | "richtext" | "number" | "boolean" | "select" | "color" | "url" | "media" | "icon" | "collection" | "repeater" | "date" | "form";
  group: "content" | "data" | "behavior" | "style";
  default?: unknown;
  options?: { label: string; value: string }[];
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
export class BlockRegistry {
  private readonly blocks = new Map<string, RegisteredBlock>();

  register(block: RegisteredBlock): this {
    if (this.blocks.has(block.type)) {
      throw new Error(`Block type "${block.type}" is already registered`);
    }
    this.blocks.set(block.type, { ...block, version: block.version ?? 1 });
    return this;
  }

  has(type: string): boolean {
    return this.blocks.has(type);
  }

  get(type: string): RegisteredBlock | undefined {
    return this.blocks.get(type);
  }

  all(): RegisteredBlock[] {
    return [...this.blocks.values()];
  }

  byCategory(category: BlockCategory): RegisteredBlock[] {
    return this.all().filter((block) => block.category === category);
  }

  /** Definitions map consumed by the shared validation pipeline. */
  definitions(): Map<string, BlockDefinition> {
    const map = new Map<string, BlockDefinition>();
    for (const block of this.blocks.values()) {
      map.set(block.type, { type: block.type, version: block.version, propsSchema: block.schema });
    }
    return map;
  }

  /** Public palette data (no zod objects) safe to send to the builder UI. */
  palette(): BlockMeta[] {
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

  defaultsFor(type: string): Record<string, unknown> {
    return this.get(type)?.defaults ?? {};
  }
}

export const blockRegistry = new BlockRegistry();

export function buildDefaults(fields: BlockPropField[]): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const field of fields) {
    if (field.default === undefined) continue;
    const segments = field.key.split(".");
    let cursor = result;
    segments.slice(0, -1).forEach((segment) => {
      if (typeof cursor[segment] !== "object" || cursor[segment] === null) cursor[segment] = {};
      cursor = cursor[segment] as Record<string, unknown>;
    });
    cursor[segments[segments.length - 1] as string] = field.default;
  }
  return result;
}

