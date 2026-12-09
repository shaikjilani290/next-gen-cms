import { EntitySubscriberInterface, EventSubscriber, InsertEvent, UpdateEvent } from "typeorm";

/**
 * Fills `createdAt` / `updatedAt` on every write.
 *
 * MySQL runs in strict mode: a NOT NULL `datetime` column without a server
 * default raises "Field 'createdAt' doesn't have a default value", and schema
 * defaults are avoided so migrations stay portable across MySQL versions.
 * Timestamps are therefore owned by the application and stamped here for every
 * entity that carries these columns.
 */
@EventSubscriber()
export class TimestampSubscriber implements EntitySubscriberInterface {
  beforeInsert(event: InsertEvent<Record<string, unknown>>): void {
    const entity = event.entity;
    if (!entity) return;
    const now = new Date();
    const columns = event.metadata.columns;
    if (columns.some((c) => c.propertyName === "createdAt") && !entity.createdAt) {
      entity.createdAt = now;
    }
    if (columns.some((c) => c.propertyName === "updatedAt") && !entity.updatedAt) {
      entity.updatedAt = now;
    }
  }

  beforeUpdate(event: UpdateEvent<Record<string, unknown>>): void {
    const entity = event.entity;
    if (!entity) return;
    if (event.metadata.columns.some((c) => c.propertyName === "updatedAt")) {
      entity.updatedAt = new Date();
    }
  }
}
