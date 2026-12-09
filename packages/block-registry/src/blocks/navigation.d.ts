import { z } from "zod";
export declare const navLinkSchema: z.ZodObject<{
    label: z.ZodString;
    href: z.ZodString;
    newTab: z.ZodDefault<z.ZodBoolean>;
    icon: z.ZodOptional<z.ZodString>;
    highlight: z.ZodDefault<z.ZodBoolean>;
    children: z.ZodDefault<z.ZodArray<z.ZodObject<{
        label: z.ZodString;
        href: z.ZodString;
        description: z.ZodOptional<z.ZodString>;
    }, "strict", z.ZodTypeAny, {
        label: string;
        href: string;
        description?: string | undefined;
    }, {
        label: string;
        href: string;
        description?: string | undefined;
    }>, "many">>;
}, "strict", z.ZodTypeAny, {
    children: {
        label: string;
        href: string;
        description?: string | undefined;
    }[];
    label: string;
    href: string;
    newTab: boolean;
    highlight: boolean;
    icon?: string | undefined;
}, {
    label: string;
    href: string;
    children?: {
        label: string;
        href: string;
        description?: string | undefined;
    }[] | undefined;
    icon?: string | undefined;
    newTab?: boolean | undefined;
    highlight?: boolean | undefined;
}>;
//# sourceMappingURL=navigation.d.ts.map