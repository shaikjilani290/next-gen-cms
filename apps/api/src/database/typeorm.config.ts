import { join } from "node:path";
import { DataSource, DataSourceOptions } from "typeorm";
import { serverEnv, isProduction } from "@yourcms/config";
import { ENTITIES } from "../entities";
import { TimestampSubscriber } from "./timestamps.subscriber";

export function ormOptions(): DataSourceOptions {
  const { database } = serverEnv();
  const root = process.cwd();
  return {
    type: "mysql",
    host: database.host,
    port: database.port,
    username: database.user,
    password: database.password,
    database: database.name,
    charset: "utf8mb4",
    timezone: "Z",
    entities: ENTITIES,
    subscribers: [TimestampSubscriber],
    migrations: [join(root, "src", "database", "migrations", "*.ts")],
    migrationsTableName: "schema_migrations",
    // NEVER auto-sync: schema changes only flow through reviewed migrations.
    synchronize: false,
    logging: database.logging ? ["query", "error", "warn"] : ["error", "warn"],
    // MySQL 8.4 defaults to caching_sha2_password. Over TLS the key is fetched
    // safely; local development connects without TLS, so allowPublicKeyRetrieval
    // is enabled ONLY outside production (documented in docs/DEPLOYMENT.md).
    ssl: isProduction() ? { rejectUnauthorized: true } : undefined,
    extra: {
      connectionLimit: database.poolSize,
      maxIdle: database.poolSize,
      idleTimeout: 60_000,
      enableKeepAlive: true,
      allowPublicKeyRetrieval: !isProduction(),
    },
    migrationsRun: false,
    maxQueryExecutionTime: 2000,
  } satisfies DataSourceOptions;
}

export const AppDataSource = new DataSource(ormOptions());
