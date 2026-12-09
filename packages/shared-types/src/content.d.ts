/**
 * Versioned JSON content model. This is the single source of truth shared by
 * the API, the builder and the renderer. Content JSON never contains
 * executable code: every value is data and is validated against the block
 * registry schemas.
 */
export declare const CONTENT_SCHEMA_VERSION = 1;
export type BlockId = string;
export type PageId = string;
export type Breakpoint = "base" | "tablet" | "mobile";
/** Controlled style values. Anything outside these shapes is rejected. */
export interface StyleValues {
    display?: "block" | "flex" | "grid" | "inline" | "inline-block" | "none";
    flexDirection?: "row" | "row-reverse" | "column" | "column-reverse";
    flexWrap?: "nowrap" | "wrap" | "wrap-reverse";
    justifyContent?: "flex-start" | "center" | "flex-end" | "space-between" | "space-around" | "space-evenly";
    alignItems?: "stretch" | "flex-start" | "center" | "flex-end" | "baseline";
    gap?: string;
    gridColumns?: number;
    gridAutoFit?: boolean;
    width?: string;
    minWidth?: string;
    maxWidth?: string;
    height?: string;
    minHeight?: string;
    maxHeight?: string;
    padding?: string;
    paddingTop?: string;
    paddingRight?: string;
    paddingBottom?: string;
    paddingLeft?: string;
    margin?: string;
    marginTop?: string;
    marginRight?: string;
    marginBottom?: string;
    marginLeft?: string;
    fontSize?: string;
    fontWeight?: number;
    lineHeight?: number | string;
    letterSpacing?: string;
    textAlign?: "left" | "center" | "right" | "justify";
    textTransform?: "none" | "uppercase" | "lowercase" | "capitalize";
    fontFamily?: string;
    color?: string;
    backgroundColor?: string;
    backgroundImage?: string;
    backgroundGradient?: string;
    backgroundSize?: "cover" | "contain" | "auto";
    backgroundPosition?: string;
    backgroundRepeat?: "no-repeat" | "repeat" | "repeat-x" | "repeat-y";
    backgroundAttachment?: "scroll" | "fixed";
    borderWidth?: string;
    borderStyle?: "none" | "solid" | "dashed" | "dotted";
    borderColor?: string;
    borderRadius?: string;
    boxShadow?: "none" | "xs" | "sm" | "md" | "lg" | "xl" | "glow";
    opacity?: number;
    overflow?: "visible" | "hidden" | "auto";
    position?: "static" | "relative" | "sticky";
    hoverColor?: string;
    hoverBackgroundColor?: string;
    hoverOpacity?: number;
    hoverTransform?: "none" | "scale-1.02" | "scale-1.05" | "translate-up" | "translate-down";
}
export type StylePropertyKey = keyof StyleValues;
export interface ResponsiveStyles {
    base?: StyleValues;
    tablet?: StyleValues;
    mobile?: StyleValues;
}
export type AnimationPreset = "fade-in" | "fade-out" | "slide-up" | "slide-down" | "slide-left" | "slide-right" | "zoom-in" | "zoom-out" | "rotate" | "stagger" | "reveal" | "parallax" | "scale" | "scroll-progress" | "counter" | "text-reveal";
export type AnimationTrigger = "on-load" | "on-scroll" | "on-hover";
export type AnimationEasing = "none" | "power1.out" | "power2.out" | "power3.out" | "power4.out" | "back.out(1.7)" | "expo.out" | "sine.inOut" | "elastic.out(1,0.5)";
export interface AnimationConfig {
    preset?: AnimationPreset;
    duration?: number;
    delay?: number;
    easing?: AnimationEasing;
    direction?: "up" | "down" | "left" | "right";
    distance?: number;
    trigger?: AnimationTrigger;
    scrollStart?: number;
    stagger?: number;
    repeat?: number;
    yoyo?: boolean;
    once?: boolean;
}
export interface BlockBinding {
    /** Property path inside `props`, e.g. "title" or "items.0.label". */
    property: string;
    /** Controlled expression, e.g. `{{ entry.title }}`. No code execution. */
    expression: string;
}
export interface ContentBlock {
    id: BlockId;
    type: string;
    version: number;
    props: Record<string, unknown>;
    styles?: StyleValues;
    responsive?: {
        tablet?: StyleValues;
        mobile?: StyleValues;
        hideOn?: Breakpoint[];
    };
    animation?: AnimationConfig;
    bindings?: BlockBinding[];
    children?: ContentBlock[];
    locked?: boolean;
}
export interface PageSettings {
    title: string;
    layout: string;
    hideHeader?: boolean;
    hideFooter?: boolean;
    fullWidth?: boolean;
    backgroundColor?: string;
    customCss?: string;
}
export interface PageContent {
    schemaVersion: number;
    pageId: PageId;
    settings: PageSettings;
    blocks: ContentBlock[];
}
export declare const PAGE_STATUSES: readonly ["draft", "in_review", "published", "archived"];
export type PageStatus = (typeof PAGE_STATUSES)[number];
export interface PageRecord {
    id: string;
    siteId: string;
    slug: string;
    title: string;
    status: PageStatus;
    isHomepage: boolean;
    isDynamic: boolean;
    collectionId: string | null;
    content: PageContent;
    publishedAt: string | null;
    updatedAt: string;
    createdAt: string;
    version: number;
}
export interface MenuItemNode {
    id: string;
    label: string;
    href: string;
    children?: MenuItemNode[];
    target?: "_self" | "_blank";
}
export interface SeoSettings {
    title?: string;
    description?: string;
    canonical?: string;
    robots?: "index,follow" | "noindex,follow" | "index,nofollow" | "noindex,nofollow";
    ogTitle?: string;
    ogDescription?: string;
    ogImage?: string;
    twitterCard?: "summary" | "summary_large_image";
    structuredDataType?: "none" | "WebSite" | "Organization" | "Article" | "LocalBusiness";
    breadcrumbsEnabled?: boolean;
}
//# sourceMappingURL=content.d.ts.map