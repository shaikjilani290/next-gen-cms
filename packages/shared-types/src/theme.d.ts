export interface ThemeDesignTokens {
    colors: {
        brand: string;
        brandContrast: string;
        secondary: string;
        accent: string;
        background: string;
        surface: string;
        text: string;
        textMuted: string;
        border: string;
    };
    typography: {
        headingFont: string;
        bodyFont: string;
        baseSize: string;
        headingScale: [string, string, string, string, string, string];
        fontWeightBold: number;
        fontWeightRegular: number;
        lineHeight: number;
    };
    spacing: {
        xs: string;
        sm: string;
        md: string;
        lg: string;
        xl: string;
        xxl: string;
    };
    radius: {
        sm: string;
        md: string;
        lg: string;
        full: string;
    };
    shadows: {
        sm: string;
        md: string;
        lg: string;
    };
    container: {
        width: string;
        narrow: string;
    };
    breakpoints: {
        tablet: number;
        mobile: number;
    };
    buttons: {
        radius: string;
        fontWeight: number;
        paddingY: string;
        paddingX: string;
    };
}
export interface ThemeMarkup {
    blocks: unknown[];
    settings?: Record<string, unknown>;
}
export interface ThemeLayoutDefinition {
    id: string;
    name: string;
    headerRef?: string | null;
    footerRef?: string | null;
    fullWidth?: boolean;
}
export interface ThemePageDefinition {
    slug: string;
    title: string;
    isHomepage?: boolean;
    layout?: string;
    seo?: Record<string, unknown>;
    content: {
        blocks: unknown[];
        settings?: Record<string, unknown>;
    };
}
export interface ThemeManifest {
    id: string;
    name: string;
    version: string;
    description: string;
    author: string;
    category: string;
    tags?: string[];
    previewImage?: string;
    bundled?: boolean;
    compat: {
        platform: string;
        minSchemaVersion: number;
    };
    plan: "free" | "starter" | "professional" | "agency";
    pages: string[];
    layouts: string[];
    headers: string[];
    footers: string[];
    requiredBlocks?: string[];
    requiredPlugins?: string[];
}
//# sourceMappingURL=theme.d.ts.map