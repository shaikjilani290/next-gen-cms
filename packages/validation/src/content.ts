import { z } from "zod";
import { platform } from "@yourcms/config";
import { CONTENT_SCHEMA_VERSION } from "@yourcms/shared-types";
import { animationSchema, responsiveSchema, styleValuesSchema } from "./styles";
import { assertSafeCssValue, isSafeLink } from "./safe-values";

export interface BlockValidationIssue {
  path: string;
  code: string;
  message: string;
  blockId?: string;
  blockType?: string;
}

export interface BlockDefinition {
  type: string;
  version: number;
  propsSchema: z.ZodType<Record<string, unknown>>;
}

export interface ValidateOptions {
  definitions: Map<string, BlockDefinition>;
  /** Unknown types are preserved but flagged. Themes may require strictness. */
  allowUnknown?: boolean;
  maxBytes?: number;
}

const ID_PATTERN = /^[A-Za-z0-9_-]{6,64}$/;
const TYPE_PATTERN = /^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/;

const blockBaseShape = {
  id: z.string().regex(ID_PATTERN, "Block ids must be 6-64 url-safe characters"),
  type: z.string().regex(TYPE_PATTERN, "Block type must be kebab-case"),
  version: z.number().int().min(1).max(1000),
  props: z.record(z.unknown()),
  styles: styleValuesSchema.optional(),
  responsive: responsiveSchema.optional(),
  animation: animationSchema.optional(),
  bindings: z
    .array(
      z
        .object({
          property: z.string().regex(/^[a-zA-Z0-9_.]{1,120}$/, "Unsupported binding path"),
          expression: z
            .string()
            .max(200)
            .regex(/^\{\{\s*[a-zA-Z_][a-zA-Z0-9_.]*(\s*\|\s*[a-zA-Z]+)?\s*\}\}$/, "Bindings must use {{ entry.field }} syntax"),
        })
        .strict(),
    )
    .max(50)
    .optional(),
  locked: z.boolean().optional(),
};

export const pageSettingsSchema = z
  .object({
    title: z.string().max(191).default("Untitled page"),
    layout: z.string().max(120).default("standard"),
    hideHeader: z.boolean().optional(),
    hideFooter: z.boolean().optional(),
    fullWidth: z.boolean().optional(),
    backgroundColor: z.string().max(80).optional(),
    customCss: z
      .string()
      .max(20000)
      .refine((value) => assertSafeCssValue(value.replace(/[\r\n]/g, " "), true), "Global CSS contains unsupported constructs")
      .optional(),
  })
  .strict();

function buildContentBlockSchema(depth: number): z.ZodTypeAny {
  const schema = z
    .object({
      ...blockBaseShape,
      children:
        depth < platform.limits.maxNestingDepth
          ? z.array(z.lazy(() => buildContentBlockSchema(depth + 1))).max(200).optional()
          : z.undefined(),
    })
    .strict();
  return schema;
}

export const contentBlockSchema = buildContentBlockSchema(0);

export const pageContentSchema = z
  .object({
    schemaVersion: z.literal(CONTENT_SCHEMA_VERSION).or(z.number().int().min(1).max(CONTENT_SCHEMA_VERSION)),
    pageId: z.string().max(64),
    settings: pageSettingsSchema,
    blocks: z.array(contentBlockSchema).max(platform.limits.maxPageBlocks),
  })
  .strict();

export type PageContentInput = z.infer<typeof pageContentSchema>;

export interface ValidationResult {
  valid: boolean;
  errors: BlockValidationIssue[];
  warnings: BlockValidationIssue[];
  content?: PageContentInput;
  stats: { blocks: number; maxDepth: number; unknownTypes: string[]; bytes: number };
}

function walkBlocks(
  blocks: unknown[],
  walk: (block: { id?: string; type?: string; props?: unknown; children?: unknown[] }, path: string) => void,
  path = "blocks",
  depth = 0,
): number {
  let maxDepth = depth;
  if (!Array.isArray(blocks)) return maxDepth;
  blocks.forEach((raw, index) => {
    const block = raw as { id?: string; type?: string; props?: unknown; children?: unknown[] };
    const childPath = `${path}[${index}]`;
    walk(block, childPath);
    if (Array.isArray(block?.children) && block.children.length > 0) {
      maxDepth = Math.max(maxDepth, walkBlocks(block.children, walk, `${childPath}.children`, depth + 1));
    }
  });
  return maxDepth;
}

/** Validate unsafe link targets anywhere inside props. */
function checkLinks(
  value: unknown,
  path: string,
  errors: BlockValidationIssue[],
  block: { id?: string; type?: string },
) {
  if (typeof value === "string") {
    const keyHint = path.split(/[.[\]]+/).filter(Boolean).pop() ?? "";
    if (/^(href|url|link|ctaLink|buttonLink|target)$/i.test(keyHint) && value.trim() !== "" && !isSafeLink(value)) {
      errors.push({
        path,
        code: "UNSAFE_LINK",
        message: `Link "${value.slice(0, 80)}" must be relative, https, mailto or tel`,
        blockId: block.id,
        blockType: block.type,
      });
    }
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => checkLinks(item, `${path}[${index}]`, errors, block));
    return;
  }
  if (value && typeof value === "object") {
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      checkLinks(item, `${path}.${key}`, errors, block);
    }
  }
}

/**
 * The single validation pipeline used by save, publish, theme import and
 * renderer hydration. Guarantees the renderer only ever sees safe, structured
 * content: correct shape, registered blocks, schema-valid props, allowed
 * styles and links.
 */
export function validatePageContent(raw: unknown, options: ValidateOptions): ValidationResult {
  const errors: BlockValidationIssue[] = [];
  const warnings: BlockValidationIssue[] = [];
  const bytes = Buffer.byteLength(JSON.stringify(raw ?? null), "utf8");
  const maxBytes = options.maxBytes ?? platform.limits.maxPageJsonBytes;
  if (bytes > maxBytes) {
    errors.push({ path: "$", code: "CONTENT_TOO_LARGE", message: `Content exceeds ${Math.round(maxBytes / 1024)} KB` });
    return { valid: false, errors, warnings, stats: { blocks: 0, maxDepth: 0, unknownTypes: [], bytes } };
  }

  const parsed = pageContentSchema.safeParse(raw);
  const unknownTypes = new Set<string>();
  let stats = { blocks: 0, maxDepth: 0, unknownTypes: [] as string[], bytes };
  if (!parsed.success) {
    for (const issue of parsed.error.issues.slice(0, 50)) {
      errors.push({ path: issue.path.join("."), code: "SCHEMA", message: issue.message });
    }
    if (!raw || typeof raw !== "object" || !("blocks" in (raw as object))) {
      return { valid: false, errors, warnings, stats };
    }
  }

  const candidate = (parsed.success ? parsed.data : raw) as {
    settings?: unknown;
    blocks?: unknown[];
  };
  if (!Array.isArray(candidate.blocks)) {
    errors.push({ path: "blocks", code: "SCHEMA", message: "blocks must be an array" });
    return { valid: false, errors, warnings, stats };
  }

  let count = 0;
  const maxDepth = walkBlocks(candidate.blocks, (block, path) => {
    count += 1;
    const type = typeof block?.type === "string" ? block.type : undefined;
    const id = typeof block?.id === "string" ? block.id : undefined;
    if (!type) return;
    const definition = options.definitions.get(type);
    if (!definition) {
      unknownTypes.add(type);
      if (!options.allowUnknown) {
        errors.push({
          path,
          code: "UNKNOWN_BLOCK",
          message: `Unknown block type "${type}" (plugin or theme requirement missing)`,
          blockId: id,
          blockType: type,
        });
      } else {
        warnings.push({ path, code: "UNKNOWN_BLOCK", message: `Unknown block type "${type}" kept as-is`, blockId: id, blockType: type });
      }
      return;
    }
    const result = definition.propsSchema.safeParse(block.props ?? {});
    if (!result.success) {
      for (const issue of result.error.issues.slice(0, 10)) {
        errors.push({
          path: `${path}.props.${issue.path.join(".")}`,
          code: "PROPS_SCHEMA",
          message: issue.message,
          blockId: id,
          blockType: type,
        });
      }
    }
    checkLinks(block.props ?? {}, `${path}.props`, errors, { id, type });
  });
  stats = { blocks: count, maxDepth, unknownTypes: [...unknownTypes], bytes };

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    content: errors.length === 0 && parsed.success ? parsed.data : undefined,
    stats,
  };
}

