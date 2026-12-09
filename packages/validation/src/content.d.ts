import { z } from "zod";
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
export declare const pageSettingsSchema: z.ZodObject<{
    title: z.ZodDefault<z.ZodString>;
    layout: z.ZodDefault<z.ZodString>;
    hideHeader: z.ZodOptional<z.ZodBoolean>;
    hideFooter: z.ZodOptional<z.ZodBoolean>;
    fullWidth: z.ZodOptional<z.ZodBoolean>;
    backgroundColor: z.ZodOptional<z.ZodString>;
    customCss: z.ZodOptional<z.ZodEffects<z.ZodString, string, string>>;
}, "strict", z.ZodTypeAny, {
    title: string;
    layout: string;
    backgroundColor?: string | undefined;
    hideHeader?: boolean | undefined;
    hideFooter?: boolean | undefined;
    fullWidth?: boolean | undefined;
    customCss?: string | undefined;
}, {
    backgroundColor?: string | undefined;
    title?: string | undefined;
    layout?: string | undefined;
    hideHeader?: boolean | undefined;
    hideFooter?: boolean | undefined;
    fullWidth?: boolean | undefined;
    customCss?: string | undefined;
}>;
export declare const contentBlockSchema: z.ZodTypeAny;
export declare const pageContentSchema: z.ZodObject<{
    schemaVersion: z.ZodUnion<[z.ZodLiteral<1>, z.ZodNumber]>;
    pageId: z.ZodString;
    settings: z.ZodObject<{
        title: z.ZodDefault<z.ZodString>;
        layout: z.ZodDefault<z.ZodString>;
        hideHeader: z.ZodOptional<z.ZodBoolean>;
        hideFooter: z.ZodOptional<z.ZodBoolean>;
        fullWidth: z.ZodOptional<z.ZodBoolean>;
        backgroundColor: z.ZodOptional<z.ZodString>;
        customCss: z.ZodOptional<z.ZodEffects<z.ZodString, string, string>>;
    }, "strict", z.ZodTypeAny, {
        title: string;
        layout: string;
        backgroundColor?: string | undefined;
        hideHeader?: boolean | undefined;
        hideFooter?: boolean | undefined;
        fullWidth?: boolean | undefined;
        customCss?: string | undefined;
    }, {
        backgroundColor?: string | undefined;
        title?: string | undefined;
        layout?: string | undefined;
        hideHeader?: boolean | undefined;
        hideFooter?: boolean | undefined;
        fullWidth?: boolean | undefined;
        customCss?: string | undefined;
    }>;
    blocks: z.ZodArray<z.ZodTypeAny, "many">;
}, "strict", z.ZodTypeAny, {
    schemaVersion: number;
    pageId: string;
    settings: {
        title: string;
        layout: string;
        backgroundColor?: string | undefined;
        hideHeader?: boolean | undefined;
        hideFooter?: boolean | undefined;
        fullWidth?: boolean | undefined;
        customCss?: string | undefined;
    };
    blocks: any[];
}, {
    schemaVersion: number;
    pageId: string;
    settings: {
        backgroundColor?: string | undefined;
        title?: string | undefined;
        layout?: string | undefined;
        hideHeader?: boolean | undefined;
        hideFooter?: boolean | undefined;
        fullWidth?: boolean | undefined;
        customCss?: string | undefined;
    };
    blocks: any[];
}>;
export type PageContentInput = z.infer<typeof pageContentSchema>;
export interface ValidationResult {
    valid: boolean;
    errors: BlockValidationIssue[];
    warnings: BlockValidationIssue[];
    content?: PageContentInput;
    stats: {
        blocks: number;
        maxDepth: number;
        unknownTypes: string[];
        bytes: number;
    };
}
/**
 * The single validation pipeline used by save, publish, theme import and
 * renderer hydration. Guarantees the renderer only ever sees safe, structured
 * content: correct shape, registered blocks, schema-valid props, allowed
 * styles and links.
 */
export declare function validatePageContent(raw: unknown, options: ValidateOptions): ValidationResult;
//# sourceMappingURL=content.d.ts.map