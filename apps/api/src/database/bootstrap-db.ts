/** Shared helpers for the development database scripts (reset-dev, seed). */
import { DataSource } from "typeorm";
import { ormOptions } from "./typeorm.config";

export async function runMigrations(): Promise<void> {
  const dataSource = new DataSource(ormOptions());
  await dataSource.initialize();
  try {
    const applied = await dataSource.runMigrations({ transaction: "each" });
    console.log(applied.length ? `Applied ${applied.length} migration(s)` : "No pending migrations");
  } finally {
    await dataSource.destroy();
  }
}

export async function seedDatabase(): Promise<void> {
  const { seed } = await import("./seed");
  await seed();
}
