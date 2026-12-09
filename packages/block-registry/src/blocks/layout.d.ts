import { z } from "zod";
export declare const sectionProps: z.ZodObject<{
    container: z.ZodDefault<z.ZodEnum<["boxed", "full", "narrow"]>>;
    gap: z.ZodDefault<z.ZodEnum<["none", "sm", "md", "lg", "xl"]>>;
    paddingY: z.ZodDefault<z.ZodEnum<["none", "sm", "md", "lg", "xl"]>>;
    background: z.ZodDefault<z.ZodEnum<["none", "surface", "muted", "primary", "accent", "gradient", "custom"]>>;
    customBackgroundColor: z.ZodOptional<z.ZodEffects<z.ZodString, string, string>>;
    divider: z.ZodDefault<z.ZodBoolean>;
    columns: z.ZodDefault<z.ZodEnum<["auto", "1", "2", "3", "4", "6", "12"]>>;
    reverseOnMobile: z.ZodDefault<z.ZodBoolean>;
}, "strict", z.ZodTypeAny, {
    gap: "none" | "sm" | "md" | "lg" | "xl";
    container: "boxed" | "full" | "narrow";
    paddingY: "none" | "sm" | "md" | "lg" | "xl";
    background: "none" | "custom" | "surface" | "muted" | "primary" | "accent" | "gradient";
    divider: boolean;
    columns: "1" | "2" | "3" | "4" | "auto" | "6" | "12";
    reverseOnMobile: boolean;
    customBackgroundColor?: string | undefined;
}, {
    gap?: "none" | "sm" | "md" | "lg" | "xl" | undefined;
    container?: "boxed" | "full" | "narrow" | undefined;
    paddingY?: "none" | "sm" | "md" | "lg" | "xl" | undefined;
    background?: "none" | "custom" | "surface" | "muted" | "primary" | "accent" | "gradient" | undefined;
    customBackgroundColor?: string | undefined;
    divider?: boolean | undefined;
    columns?: "1" | "2" | "3" | "4" | "auto" | "6" | "12" | undefined;
    reverseOnMobile?: boolean | undefined;
}>;
//# sourceMappingURL=layout.d.ts.map