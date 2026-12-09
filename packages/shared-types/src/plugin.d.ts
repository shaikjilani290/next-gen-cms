export declare const PLUGIN_PERMISSIONS: readonly ["content.read", "content.write", "media.read", "forms.submit", "analytics.track", "settings.read", "frontend.script"];
export type PluginPermission = (typeof PLUGIN_PERMISSIONS)[number];
export interface PluginManifest {
    id: string;
    name: string;
    version: string;
    description: string;
    author: string;
    compat: {
        platform: string;
        minAppVersion: string;
        maxAppVersion?: string;
    };
    permissions: PluginPermission[];
    blocks: string[];
    settingsSchema: Record<string, unknown>;
    dependencies: string[];
    capabilities: string[];
    bundled: boolean;
    assets?: {
        css?: string[];
        frontendScript?: string;
    };
}
export interface PluginRuntimeConfig {
    enabled: boolean;
    settings: Record<string, unknown>;
}
//# sourceMappingURL=plugin.d.ts.map