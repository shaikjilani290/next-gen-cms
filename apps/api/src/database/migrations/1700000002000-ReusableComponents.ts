import type { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Reusable components gain the ADR-018 treatment: draft/published content
 * pairs with independent version counters, lifecycle status, and bounded
 * revision history (newest 100 per component, mirroring pages/documents).
 *
 * Existing rows (if any) default to status 'draft' — nothing is auto-published.
 */
const ALTER_UP = `ALTER TABLE \`reusable_components\`
  ADD COLUMN \`category\` varchar(80) NOT NULL DEFAULT 'general',
  ADD COLUMN \`tags\` json NULL,
  ADD COLUMN \`status\` varchar(16) NOT NULL DEFAULT 'draft',
  ADD COLUMN \`publishedBlocks\` json NULL,
  ADD COLUMN \`draftVersion\` int NOT NULL DEFAULT '0',
  ADD COLUMN \`publishedVersion\` int NOT NULL DEFAULT '0',
  ADD COLUMN \`publishedAt\` datetime(3) NULL,
  ADD COLUMN \`updatedByUserId\` char(36) NULL`;

const ALTER_DOWN = `ALTER TABLE \`reusable_components\`
  DROP COLUMN \`category\`,
  DROP COLUMN \`tags\`,
  DROP COLUMN \`status\`,
  DROP COLUMN \`publishedBlocks\`,
  DROP COLUMN \`draftVersion\`,
  DROP COLUMN \`publishedVersion\`,
  DROP COLUMN \`publishedAt\`,
  DROP COLUMN \`updatedByUserId\``;

const CREATE_REVISIONS = `CREATE TABLE \`reusable_component_revisions\` (\`id\` char(36) NOT NULL, \`componentId\` char(36) NOT NULL, \`revisionNumber\` int NOT NULL, \`content\` json NOT NULL, \`label\` varchar(200) NULL, \`changeKind\` varchar(24) NOT NULL DEFAULT 'autosave', \`createdByUserId\` char(36) NULL, \`createdAt\` datetime(3) NOT NULL, INDEX \`idx_component_revisions_component\` (\`componentId\`), UNIQUE INDEX \`uq_component_revisions_number\` (\`componentId\`, \`revisionNumber\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`;

export class ReusableComponents1700000002000 implements MigrationInterface {
  name = "ReusableComponents1700000002000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(ALTER_UP);
    await queryRunner.query(CREATE_REVISIONS);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS \`reusable_component_revisions\``);
    await queryRunner.query(ALTER_DOWN);
  }
}