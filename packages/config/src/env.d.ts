/**
 * Environment access helpers with secure defaults. `env.require` throws in
 * production when a secret is missing instead of silently falling back.
 */
export type NodeEnv = "development" | "test" | "production";
export declare function nodeEnv(): NodeEnv;
export declare function isProduction(): boolean;
declare function str(key: string, fallback?: string): string;
declare function num(key: string, fallback: number): number;
declare function bool(key: string, fallback: boolean): boolean;
export declare const env: {
    str: typeof str;
    num: typeof num;
    bool: typeof bool;
    nodeEnv: typeof nodeEnv;
    isProduction: typeof isProduction;
    require(key: string): string;
};
export declare const serverEnv: () => {
    database: {
        host: string;
        port: number;
        name: string;
        user: string;
        password: string;
        poolSize: number;
        logging: boolean;
    };
    redis: {
        host: string;
        port: number;
        password: string;
        db: number;
    };
    api: {
        port: number;
        corsOrigins: string[];
        appUrl: string;
        apiUrl: string;
        publicSiteUrl: string;
        maintenanceMode: boolean;
        trustProxy: boolean;
    };
    auth: {
        accessSecret: string;
        refreshSecret: string;
        accessTtl: number;
        refreshTtlDays: number;
        rememberTtlDays: number;
        cookieSecret: string;
    };
    storage: {
        driver: "local" | "s3";
        localRoot: string;
        s3: {
            endpoint: string;
            region: string;
            bucket: string;
            accessKeyId: string;
            secretAccessKey: string;
            forcePathStyle: boolean;
        };
    };
    mail: {
        driver: "local" | "smtp";
        from: string;
        smtp: {
            host: string;
            port: number;
            user: string;
            password: string;
        };
    };
    billing: {
        driver: "local-mock" | "stripe";
        webhookSecret: string;
    };
    jobs: {
        inline: boolean;
    };
    seed: {
        adminEmail: string;
        adminPassword: string;
        ownerEmail: string;
        ownerPassword: string;
        editorEmail: string;
        editorPassword: string;
        theme: string;
    };
};
export type ServerEnv = ReturnType<typeof serverEnv>;
export {};
//# sourceMappingURL=env.d.ts.map