#!/usr/bin/env node
/** Create the application database (and the restricted app user) if missing. */
import mysql from "mysql2/promise";
import { readFileSync, existsSync } from "node:fs";

function loadEnv() {
  const file = existsSync(".env") ? ".env" : existsSync("../../.env") ? "../../.env" : null;
  if (!file) return {};
  const env = {};
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (!match) continue;
    env[match[1]] = match[2].replace(/^["']|["']$/g, "");
  }
  return env;
}

const fileEnv = loadEnv();
const get = (key, fallback) => process.env[key] ?? fileEnv[key] ?? fallback;

const host = get("DB_HOST", "127.0.0.1");
const port = Number(get("DB_PORT", "3306"));
const database = get("DB_NAME", "yourcms");
const user = get("DB_USER", "root");
const password = get("DB_PASSWORD", "");
const rootUser = get("DB_ROOT_USER", user);
const rootPassword = get("DB_ROOT_PASSWORD", password);

async function main() {
  const connection = await mysql.createConnection({
    host,
    port,
    user: rootUser,
    password: rootPassword,
    multipleStatements: false,
  });
  try {
    const [rows] = await connection.query("SHOW DATABASES LIKE ?", [database]);
    if (rows.length === 0) {
      await connection.query(
        `CREATE DATABASE \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`,
      );
      console.log(`Created database ${database}`);
    } else {
      console.log(`Database ${database} already exists`);
    }
    if (rootUser !== user) {
      await connection.query(`CREATE USER IF NOT EXISTS ?@'%' IDENTIFIED BY ?`, [user, password]);
      await connection.query(`GRANT ALL PRIVILEGES ON \`${database}\`.* TO ?@'%'`, [user]);
      await connection.query("FLUSH PRIVILEGES");
      console.log(`Ensured database user ${user}`);
    }
  } finally {
    await connection.end();
  }
}

main().catch((error) => {
  console.error(`Database bootstrap failed: ${error.message}`);
  process.exit(1);
});

