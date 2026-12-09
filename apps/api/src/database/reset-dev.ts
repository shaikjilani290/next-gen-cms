/**
 * Drops and re-creates the development database from migrations, then seeds it.
 *
 *   pnpm db:reset-dev            # only allowed when NODE_ENV is not production
 *   pnpm db:reset-dev --keep     # migrations only, keep existing data
 *
 * This never touches another database: the target name comes from DB_NAME and
 * must be the configured development database.
 */
import "../load-env";
import mysql from "mysql2/promise";
import { isProduction, serverEnv } from "@yourcms/config";
import { runMigrations, seedDatabase } from "./bootstrap-db";

async function main(): Promise<void> {
  const env = serverEnv();
  if (isProduction()) {
    console.error("Refusing to reset a production database. Set NODE_ENV=development.");
    process.exit(1);
  }
  const keepData = process.argv.includes("--keep");
  const connection = await mysql.createConnection({
    host: env.database.host,
    port: env.database.port,
    user: env.database.user,
    password: env.database.password,
    multipleStatements: false,
  });

  try {
    if (!keepData) {
      console.log(`Dropping database ${env.database.name} ...`);
      await connection.query(`DROP DATABASE IF EXISTS \`${env.database.name}\``);
    }
    await connection.query(`CREATE DATABASE IF NOT EXISTS \`${env.database.name}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`);
  } finally {
    await connection.end();
  }

  await runMigrations();
  if (!keepData) await seedDatabase();
  console.log("Development database is ready.");
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("Reset failed:", error);
    process.exit(1);
  });
