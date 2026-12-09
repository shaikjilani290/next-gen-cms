"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.animationSchema = exports.responsiveSchema = exports.styleValuesSchema = void 0;
const zod_1 = require("zod");
const safe_values_1 = require("./safe-values");
const optionalLength = safe_values_1.zCssLength.optional();
const optionalColor = safe_values_1.zHexOrTokenColor.optional();
exports.styleValuesSchema = zod_1.z
    .object({
    display: zod_1.z.enum(["block", "flex", "grid", "inline", "inline-block", "none"]).optional(),
    flexDirection: zod_1.z.enum(["row", "row-reverse", "column", "column-reverse"]).optional(),
    flexWrap: zod_1.z.enum(["nowrap", "wrap", "wrap-reverse"]).optional(),
    justifyContent: zod_1.z
        .enum(["flex-start", "center", "flex-end", "space-between", "space-around", "space-evenly"])
        .optional(),
    alignItems: zod_1.z.enum(["stretch", "flex-start", "center", "flex-end", "baseline"]).optional(),
    gap: safe_values_1.zCssLength.optional(),
    gridColumns: zod_1.z.number().int().min(1).max(12).optional(),
    gridAutoFit: zod_1.z.boolean().optional(),
    width: optionalLength,
    minWidth: optionalLength,
    maxWidth: optionalLength,
    height: optionalLength,
    minHeight: optionalLength,
    maxHeight: optionalLength,
    padding: safe_values_1.zCssSpacing.optional(),
    paddingTop: optionalLength,
    paddingRight: optionalLength,
    paddingBottom: optionalLength,
    paddingLeft: optionalLength,
    margin: safe_values_1.zCssSpacing.optional(),
    marginTop: safe_values_1.zCssLength.optional(),
    marginRight: safe_values_1.zCssLength.optional(),
    marginBottom: safe_values_1.zCssLength.optional(),
    marginLeft: safe_values_1.zCssLength.optional(),
    fontSize: optionalLength,
    fontWeight: zod_1.z.number().int().min(100).max(900).multipleOf(100).optional(),
    lineHeight: zod_1.z
        .union([zod_1.z.number().min(0.5).max(4), safe_values_1.zCssLength])
        .optional(),
    letterSpacing: zod_1.z
        .string()
        .max(20)
        .refine((value) => /^-?\d+(\.\d+)?(px|rem|em)$/.test(value), "Unsupported letter spacing")
        .optional(),
    textAlign: zod_1.z.enum(["left", "center", "right", "justify"]).optional(),
    textTransform: zod_1.z.enum(["none", "uppercase", "lowercase", "capitalize"]).optional(),
    fontFamily: zod_1.z
        .string()
        .max(120)
        .refine((value) => /^[A-Za-z0-9 ,"\-]+$/.test(value), "Unsupported font family")
        .optional(),
    color: optionalColor,
    backgroundColor: optionalColor,
    backgroundImage: zod_1.z
        .string()
        .max(500)
        .refine((value) => {
        const match = /^url\(([^)]+)\)$/i.exec(value.trim());
        if (!match)
            return false;
        const target = (match[1] ?? "").replace(/^["']|["']$/g, "");
        return (0, safe_values_1.isSafeCssUrlValue)(target);
    }, "Background images must be uploaded media shown with a relative url()")
        .optional(),
    backgroundGradient: zod_1.z
        .string()
        .max(400)
        .refine((value) => /^(linear|radial)-gradient\([^;{}<>@]+(deg|to [a-z ]+)?,?[^;{}<>@]*\)$/i.test(value.trim()) && (0, safe_values_1.assertSafeCssValue)(value), "Unsupported gradient")
        .optional(),
    backgroundSize: zod_1.z.enum(["cover", "contain", "auto"]).optional(),
    backgroundPosition: zod_1.z
        .string()
        .max(60)
        .refine((value) => /^(center|top|bottom|left|right)(\s+(center|top|bottom|left|right))?$|^\d+(\.\d+)?% \d+(\.\d+)?%$/.test(value.trim()), "Unsupported background position")
        .optional(),
    backgroundRepeat: zod_1.z.enum(["no-repeat", "repeat", "repeat-x", "repeat-y"]).optional(),
    backgroundAttachment: zod_1.z.enum(["scroll", "fixed"]).optional(),
    borderWidth: optionalLength,
    borderStyle: zod_1.z.enum(["none", "solid", "dashed", "dotted"]).optional(),
    borderColor: optionalColor,
    borderRadius: optionalLength,
    boxShadow: zod_1.z.enum(["none", "xs", "sm", "md", "lg", "xl", "glow"]).optional(),
    opacity: zod_1.z.number().min(0).max(1).optional(),
    overflow: zod_1.z.enum(["visible", "hidden", "auto"]).optional(),
    position: zod_1.z.enum(["static", "relative", "sticky"]).optional(),
    hoverColor: optionalColor,
    hoverBackgroundColor: optionalColor,
    hoverOpacity: zod_1.z.number().min(0).max(1).optional(),
    hoverTransform: zod_1.z.enum(["none", "scale-1.02", "scale-1.05", "translate-up", "translate-down"]).optional(),
})
    .strict();
exports.responsiveSchema = zod_1.z
    .object({
    tablet: exports.styleValuesSchema.optional(),
    mobile: exports.styleValuesSchema.optional(),
    hideOn: zod_1.z.array(zod_1.z.enum(["base", "tablet", "mobile"])).max(3).optional(),
})
    .strict();
exports.animationSchema = zod_1.z
    .object({
    preset: zod_1.z
        .enum([
        "fade-in", "fade-out", "slide-up", "slide-down", "slide-left", "slide-right", "zoom-in",
        "zoom-out", "rotate", "stagger", "reveal", "parallax", "scale", "scroll-progress", "counter",
        "text-reveal",
    ])
        .optional(),
    duration: zod_1.z.number().min(0.05).max(10).optional(),
    delay: zod_1.z.number().min(0).max(10).optional(),
    easing: zod_1.z
        .enum(["none", "power1.out", "power2.out", "power3.out", "power4.out", "back.out(1.7)", "expo.out", "sine.inOut", "elastic.out(1,0.5)"])
        .optional(),
    direction: zod_1.z.enum(["up", "down", "left", "right"]).optional(),
    distance: zod_1.z.number().min(0).max(1000).optional(),
    trigger: zod_1.z.enum(["on-load", "on-scroll", "on-hover"]).optional(),
    scrollStart: zod_1.z.number().min(0).max(1).optional(),
    stagger: zod_1.z.number().min(0).max(2).optional(),
    repeat: zod_1.z.number().int().min(-1).max(20).optional(),
    yoyo: zod_1.z.boolean().optional(),
    once: zod_1.z.boolean().optional(),
})
    .strict();
//# sourceMappingURL=styles.js.map