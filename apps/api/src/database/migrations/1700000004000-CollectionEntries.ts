import type { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Dynamic collections foundation (P1-C2 / ADR-022):
 *  - `collection_entries` gains the ADR-018/020/021 publication pattern:
 *    a `publishedData` snapshot beside the working draft `data`, plus
 *    `publishedVersion` and `updatedByUserId`. Public routes render ONLY
 *    `publishedData` — draft edits never reach the live site.
 *  - `collections` gains `schemaVersion` for optimistic locking of schema
 *    (field/settings) edits.
 *  - `collection_entry_revisions`: bounded history (newest 100 per entry),
 *    snapshotting {data, slug} on create/update/publish/restore.
 *
 * Down migration drops the new table and columns (additive-only changes;
 * no existing data is modified).
 */
export class CollectionEntries1700000004000 implements MigrationInterface {
  name = "CollectionEntries1700000004000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE \`collection_entries\`
        ADD COLUMN \`publishedData\` json NULL,
        ADD COLUMN \`publishedVersion\` int NOT NULL DEFAULT '0',
        ADD COLUMN \`updatedByUserId\` char(36) NULL`,
    );
    await queryRunner.query(`ALTER TABLE \`collections\` ADD COLUMN \`schemaVersion\` int NOT NULL DEFAULT '1'`);
    // publishedAt needs millisecond precision so entries published in the same
    // second keep a deterministic newest-first order (ADR-022).
    await queryRunner.query(`ALTER TABLE \`collection_entries\` MODIFY \`publishedAt\` datetime(3) NULL`)
    await queryRunner.query(
      `CREATE TABLE \`collection_entry_revisions\` (
        \`id\` char(36) NOT NULL,
        \`entryId\` char(36) NOT NULL,
        \`revisionNumber\` int NOT NULL,
        \`content\` json NOT NULL,
        \`label\` varchar(200) NULL,
        \`changeKind\` varchar(24) NOT NULL DEFAULT 'update',
        \`createdByUserId\` char(36) NULL,
        \`createdAt\` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        INDEX \`idx_entry_revisions_entry\` (\`entryId\`),
        UNIQUE INDEX \`uq_entry_revisions_number\` (\`entryId\`, \`revisionNumber\`),
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS \`collection_entry_revisions\``);
    await queryRunner.query(`ALTER TABLE \`collections\` DROP COLUMN \`schemaVersion\``);
    await queryRunner.query(
      `ALTER TABLE \`collection_entries\`
        DROP COLUMN \`publishedData\`,
        DROP COLUMN \`publishedVersion\`,
        DROP COLUMN \`updatedByUserId\``,
    );
  }
}
