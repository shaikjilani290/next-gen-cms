/**
 * Environment access helpers with secure defaults. `env.require` throws in
 * production when a secret is missing instead of silently falling back.
 */

export type NodeEnv = "development" | "test" | "production";

export function nodeEnv(): NodeEnv {
  const raw = (typeof process !== "undefined" && process.env.NODE_ENV) || "development";
  if (raw === "production" || raw === "test") return raw;
  return "development";
}

export function isProduction(): boolean {
  return nodeEnv() === "production";
}

function str(key: string, fallback?: string): string {
  const value = typeof process !== "undefined" ? process.env[key] : undefined;
  if (value !== undefined && value !== "") return value;
  if (fallback !== undefined) return fallback;
  return "";
}

function num(key: string, fallback: number): number {
  const raw = str(key);
  const parsed = Number(raw);
  return raw !== "" && Number.isFinite(parsed) ? parsed : fallback;
}

function bool(key: string, fallback: boolean): boolean {
  const raw = str(key);
  if (raw === "") return fallback;
  return ["1", "true", "yes", "on"].includes(raw.toLowerCase());
}

export const env = {
  str,
  num,
  bool,
  nodeEnv,
  isProduction,
  require(key: string): string {
    const value = str(key);
    if (!value) {
      if (isProduction()) {
        throw new Error(`Missing required environment variable: ${key}`);
      }
      // Development / test: deterministic local placeholder, clearly not a
      // production credential.
      return `dev-only-placeholder-${key.toLowerCase()}`;
    }
    return value;
  },
};

/**
 * Fail fast when a production deployment still advertises loopback URLs.
 * Local development legitimately uses localhost, so this only runs in
 * production and only reports the specific variables at fault.
 */
export function validateServerEnv(env: ReturnType<typeof serverEnv>): string[] {
  if (!isProduction()) return [];
  const problems: string[] = [];
  const isLocal = (url: string) => /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?\/?$/i.test(url) || url === "";
  if (isLocal(env.api.apiUrl)) problems.push("NEXT_PUBLIC_API_URL must be the public API origin in production");
  if (isLocal(env.api.appUrl)) problems.push("NEXT_PUBLIC_APP_URL must be the public dashboard origin in production");
  if (isLocal(env.api.publicSiteUrl)) problems.push("PUBLIC_SITE_URL must be the public site origin in production");
  if (env.api.apiUrl.startsWith("http://")) problems.push("NEXT_PUBLIC_API_URL must use https in production");
  return problems;
}

export const serverEnv = () => ({
  database: {
    host: str("DB_HOST", "127.0.0.1"),
    port: num("DB_PORT", 3308),
    name: str("DB_NAME", "yourcms"),
    user: str("DB_USER", "yourcms"),
    password: str("DB_PASSWORD", ""),
    poolSize: num("DB_POOL_SIZE", 10),
    logging: bool("DB_LOGGING", false),
  },
  redis: {
    host: str("REDIS_HOST", "127.0.0.1"),
    port: num("REDIS_PORT", 6379),
    password: str("REDIS_PASSWORD", ""),
    db: num("REDIS_DB", 0),
  },
  api: {
    port: num("PORT", 4100),
    corsOrigins: str("CORS_ORIGINS", "http://localhost:3100,http://localhost:3101")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    appUrl: str("NEXT_PUBLIC_APP_URL", "http://localhost:3100"),
    apiUrl: str("NEXT_PUBLIC_API_URL", "http://localhost:4100"),
    publicSiteUrl: str("PUBLIC_SITE_URL", "http://localhost:3101"),
    maintenanceMode: bool("MAINTENANCE_MODE", false),
    trustProxy: bool("TRUST_PROXY", false),
  },
  auth: {
    accessSecret: env.require("JWT_ACCESS_SECRET"),
    refreshSecret: env.require("JWT_REFRESH_SECRET"),
    accessTtl: num("JWT_ACCESS_TTL", 900),
    refreshTtlDays: num("JWT_REFRESH_TTL_DAYS", 14),
    rememberTtlDays: num("JWT_REFRESH_REMEMBER_TTL_DAYS", 30),
    cookieSecret: env.require("COOKIE_SECRET"),
  },
  storage: {
    driver: (str("STORAGE_DRIVER", "local") as "local" | "s3") ?? "local",
    localRoot: str("STORAGE_LOCAL_ROOT", "./storage"),
    /** Public base URL for stored objects; defaults to `${api.url}/media`. */
    publicBaseUrl: str("STORAGE_PUBLIC_BASE_URL", "") || undefined,
    s3: {
      endpoint: str("S3_ENDPOINT", ""),
      region: str("S3_REGION", ""),
      bucket: str("S3_BUCKET", ""),
      accessKeyId: str("S3_ACCESS_KEY_ID", ""),
      secretAccessKey: str("S3_SECRET_ACCESS_KEY", ""),
      forcePathStyle: bool("S3_FORCE_PATH_STYLE", true),
    },
  },
  mail: {
    driver: (str("MAIL_DRIVER", "local") as "local" | "smtp") ?? "local",
    from: str("MAIL_FROM", "no-reply@localhost"),
    smtp: {
      host: str("SMTP_HOST", ""),
      port: num("SMTP_PORT", 587),
      user: str("SMTP_USER", ""),
      password: str("SMTP_PASSWORD", ""),
    },
  },
  billing: {
    driver: (str("BILLING_DRIVER", "local-mock") as "local-mock" | "stripe") ?? "local-mock",
    webhookSecret: str("BILLING_WEBHOOK_SECRET", ""),
  },
  jobs: {
    inline: bool("WORKER_INLINE", true),
  },
  seed: {
    adminEmail: str("SEED_ADMIN_EMAIL", ""),
    adminPassword: str("SEED_ADMIN_PASSWORD", ""),
    ownerEmail: str("SEED_OWNER_EMAIL", ""),
    ownerPassword: str("SEED_OWNER_PASSWORD", ""),
    editorEmail: str("SEED_EDITOR_EMAIL", ""),
    editorPassword: str("SEED_EDITOR_PASSWORD", ""),
    theme: str("SEED_THEME", "atlas"),
  },
});

export type ServerEnv = ReturnType<typeof serverEnv>;
