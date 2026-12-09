import "../src/load-env";
import { DataSource } from "typeorm";
import { ormOptions } from "../src/database/typeorm.config";

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Development helper: dump the DDL TypeORM derives from entity metadata.
 * Queries are captured instead of executed, so the database is untouched.
 */
async function main() {
  const dataSource = new DataSource(ormOptions());
  await dataSource.initialize();
  const driver: any = dataSource.driver;
  const captured: string[] = [];
  const { MysqlQueryRunner } = await import("typeorm/driver/mysql/MysqlQueryRunner");
  const proto: any = MysqlQueryRunner.prototype;
  const originalCreateTable = proto.createTable;
  const originalQuery = proto.query;
  proto.createTable = async function (table: any, ifNotExist?: boolean) {
    const query: any = this.createTableSql(table, true, ifNotExist);
    captured.push(query?.query ?? query?.text ?? String(query));
  };
  proto.query = async function (query: any) {
    const text = typeof query === "string" ? query : query?.text ?? query?.query ?? "";
    if (text && /^CREATE (TABLE|INDEX|UNIQUE)/i.test(String(text).trim())) captured.push(String(text).trim());
    return [];
  };
  const builder: any = driver.createSchemaBuilder();
  builder.driver = driver;
  builder.loadedTables = [];
  builder.loadedViews = [];
  builder.queryRunner = dataSource.createQueryRunner();
  await builder.createNewTables(true, true).catch((error: Error) => {
    process.stderr.write(`createNewTables: ${error.message}\n`);
  });
  proto.createTable = originalCreateTable;
  proto.query = originalQuery;
  await dataSource.destroy();
  const unique = [...new Set(captured)];
  const { writeFileSync } = await import("node:fs");
  writeFileSync("schema.generated.sql", unique.join(";\n\n") + ";\n", "utf8");
  process.stdout.write(`wrote ${unique.length} statements\n`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
