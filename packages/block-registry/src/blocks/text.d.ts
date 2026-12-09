import { z } from "zod";
/** Inline rich text is a restricted subset: bold, italic, links. No HTML. */
export declare const inlineSchema: z.ZodObject<{
    text: z.ZodDefault<z.ZodString>;
    bold: z.ZodOptional<z.ZodBoolean>;
    italic: z.ZodOptional<z.ZodBoolean>;
    link: z.ZodOptional<z.ZodString>;
    code: z.ZodOptional<z.ZodBoolean>;
}, "strict", z.ZodTypeAny, {
    text: string;
    code?: boolean | undefined;
    bold?: boolean | undefined;
    italic?: boolean | undefined;
    link?: string | undefined;
}, {
    code?: boolean | undefined;
    text?: string | undefined;
    bold?: boolean | undefined;
    italic?: boolean | undefined;
    link?: string | undefined;
}>;
//# sourceMappingURL=text.d.ts.map