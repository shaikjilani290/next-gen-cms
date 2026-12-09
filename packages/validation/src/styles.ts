import { z } from "zod";
import { zCssLength, zCssSpacing, zHexOrTokenColor, isSafeCssUrlValue, assertSafeCssValue } from "./safe-values";

const optionalLength = zCssLength.optional();
const optionalColor = zHexOrTokenColor.optional();

export const styleValuesSchema = z
  .object({
    display: z.enum(["block", "flex", "grid", "inline", "inline-block", "none"]).optional(),
    flexDirection: z.enum(["row", "row-reverse", "column", "column-reverse"]).optional(),
    flexWrap: z.enum(["nowrap", "wrap", "wrap-reverse"]).optional(),
    justifyContent: z
      .enum(["flex-start", "center", "flex-end", "space-between", "space-around", "space-evenly"])
      .optional(),
    alignItems: z.enum(["stretch", "flex-start", "center", "flex-end", "baseline"]).optional(),
    gap: zCssLength.optional(),
    gridColumns: z.number().int().min(1).max(12).optional(),
    gridAutoFit: z.boolean().optional(),
    width: optionalLength,
    minWidth: optionalLength,
    maxWidth: optionalLength,
    height: optionalLength,
    minHeight: optionalLength,
    maxHeight: optionalLength,
    padding: zCssSpacing.optional(),
    paddingTop: optionalLength,
    paddingRight: optionalLength,
    paddingBottom: optionalLength,
    paddingLeft: optionalLength,
    margin: zCssSpacing.optional(),
    marginTop: zCssLength.optional(),
    marginRight: zCssLength.optional(),
    marginBottom: zCssLength.optional(),
    marginLeft: zCssLength.optional(),
    fontSize: optionalLength,
    fontWeight: z.number().int().min(100).max(900).multipleOf(100).optional(),
    lineHeight: z
      .union([z.number().min(0.5).max(4), zCssLength])
      .optional(),
    letterSpacing: z
      .string()
      .max(20)
      .refine((value) => /^-?\d+(\.\d+)?(px|rem|em)$/.test(value), "Unsupported letter spacing")
      .optional(),
    textAlign: z.enum(["left", "center", "right", "justify"]).optional(),
    textTransform: z.enum(["none", "uppercase", "lowercase", "capitalize"]).optional(),
    fontFamily: z
      .string()
      .max(120)
      .refine((value) => /^[A-Za-z0-9 ,"\-]+$/.test(value), "Unsupported font family")
      .optional(),
    color: optionalColor,
    backgroundColor: optionalColor,
    backgroundImage: z
      .string()
      .max(500)
      .refine((value) => {
        const match = /^url\(([^)]+)\)$/i.exec(value.trim());
        if (!match) return false;
        const target = (match[1] ?? "").replace(/^["']|["']$/g, "");
        return isSafeCssUrlValue(target);
      }, "Background images must be uploaded media shown with a relative url()")
      .optional(),
    backgroundGradient: z
      .string()
      .max(400)
      .refine((value) => /^(linear|radial)-gradient\([^;{}<>@]+(deg|to [a-z ]+)?,?[^;{}<>@]*\)$/i.test(value.trim()) && assertSafeCssValue(value), "Unsupported gradient")
      .optional(),
    backgroundSize: z.enum(["cover", "contain", "auto"]).optional(),
    backgroundPosition: z
      .string()
      .max(60)
      .refine((value) => /^(center|top|bottom|left|right)(\s+(center|top|bottom|left|right))?$|^\d+(\.\d+)?% \d+(\.\d+)?%$/.test(value.trim()), "Unsupported background position")
      .optional(),
    backgroundRepeat: z.enum(["no-repeat", "repeat", "repeat-x", "repeat-y"]).optional(),
    backgroundAttachment: z.enum(["scroll", "fixed"]).optional(),
    borderWidth: optionalLength,
    borderStyle: z.enum(["none", "solid", "dashed", "dotted"]).optional(),
    borderColor: optionalColor,
    borderRadius: optionalLength,
    boxShadow: z.enum(["none", "xs", "sm", "md", "lg", "xl", "glow"]).optional(),
    opacity: z.number().min(0).max(1).optional(),
    overflow: z.enum(["visible", "hidden", "auto"]).optional(),
    position: z.enum(["static", "relative", "sticky"]).optional(),
    hoverColor: optionalColor,
    hoverBackgroundColor: optionalColor,
    hoverOpacity: z.number().min(0).max(1).optional(),
    hoverTransform: z.enum(["none", "scale-1.02", "scale-1.05", "translate-up", "translate-down"]).optional(),
  })
  .strict();

export const responsiveSchema = z
  .object({
    tablet: styleValuesSchema.optional(),
    mobile: styleValuesSchema.optional(),
    hideOn: z.array(z.enum(["base", "tablet", "mobile"])).max(3).optional(),
  })
  .strict();

export const animationSchema = z
  .object({
    preset: z
      .enum([
        "fade-in", "fade-out", "slide-up", "slide-down", "slide-left", "slide-right", "zoom-in",
        "zoom-out", "rotate", "stagger", "reveal", "parallax", "scale", "scroll-progress", "counter",
        "text-reveal",
      ])
      .optional(),
    duration: z.number().min(0.05).max(10).optional(),
    delay: z.number().min(0).max(10).optional(),
    easing: z
      .enum(["none", "power1.out", "power2.out", "power3.out", "power4.out", "back.out(1.7)", "expo.out", "sine.inOut", "elastic.out(1,0.5)"])
      .optional(),
    direction: z.enum(["up", "down", "left", "right"]).optional(),
    distance: z.number().min(0).max(1000).optional(),
    trigger: z.enum(["on-load", "on-scroll", "on-hover"]).optional(),
    scrollStart: z.number().min(0).max(1).optional(),
    stagger: z.number().min(0).max(2).optional(),
    repeat: z.number().int().min(-1).max(20).optional(),
    yoyo: z.boolean().optional(),
    once: z.boolean().optional(),
  })
  .strict();

export type StyleValuesInput = z.infer<typeof styleValuesSchema>;

