import type { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Versioned shared website documents (global header, global footer, design
 * tokens) with independent draft and published payloads, plus bounded
 * revision history (ADR-018).
 *
 * Backfill: every existing site_themes.headerOverride/footerOverride and
 * global_styles.tokens row becomes BOTH the draft and the published payload
 * of its document, so sites published before this migration keep rendering
 * exactly what they rendered before.
 */
const STATEMENTS: string[] = [
  `CREATE TABLE \`site_documents\` (\`id\` char(36) NOT NULL, \`siteId\` char(36) NOT NULL, \`kind\` varchar(32) NOT NULL, \`draft\` json NULL, \`published\` json NULL, \`draftVersion\` int NOT NULL DEFAULT '0', \`publishedVersion\` int NOT NULL DEFAULT '0', \`publishedAt\` datetime(3) NULL, \`createdAt\` datetime(3) NOT NULL, \`updatedAt\` datetime(3) NOT NULL, UNIQUE INDEX \`uq_site_documents_site_kind\` (\`siteId\`, \`kind\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
  `CREATE TABLE \`site_document_revisions\` (\`id\` char(36) NOT NULL, \`siteId\` char(36) NOT NULL, \`kind\` varchar(32) NOT NULL, \`revisionNumber\` int NOT NULL, \`content\` json NOT NULL, \`label\` varchar(200) NULL, \`changeKind\` varchar(24) NOT NULL DEFAULT 'autosave', \`createdByUserId\` char(36) NULL, \`createdAt\` datetime(3) NOT NULL, INDEX \`idx_site_doc_revisions_site_kind\` (\`siteId\`, \`kind\`), UNIQUE INDEX \`uq_site_doc_revisions_number\` (\`siteId\`, \`kind\`, \`revisionNumber\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
  // Backfill header/footer drafts+published from the legacy override columns.
  `INSERT INTO \`site_documents\` (\`id\`, \`siteId\`, \`kind\`, \`draft\`, \`published\`, \`draftVersion\`, \`publishedVersion\`, \`publishedAt\`, \`createdAt\`, \`updatedAt\`)
   SELECT REPLACE(UUID(), '-', ''), st.\`siteId\`, 'header', st.\`headerOverride\`, st.\`headerOverride\`, 1, 1, st.\`activatedAt\`, NOW(3), NOW(3)
   FROM \`site_themes\` st WHERE st.\`headerOverride\` IS NOT NULL`,
  `INSERT INTO \`site_documents\` (\`id\`, \`siteId\`, \`kind\`, \`draft\`, \`published\`, \`draftVersion\`, \`publishedVersion\`, \`publishedAt\`, \`createdAt\`, \`updatedAt\`)
   SELECT REPLACE(UUID(), '-', ''), st.\`siteId\`, 'footer', st.\`footerOverride\`, st.\`footerOverride\`, 1, 1, st.\`activatedAt\`, NOW(3), NOW(3)
   FROM \`site_themes\` st WHERE st.\`footerOverride\` IS NOT NULL`,
  // Backfill styles: tokens are stored as { light, dark }; published mirrors draft.
  `INSERT INTO \`site_documents\` (\`id\`, \`siteId\`, \`kind\`, \`draft\`, \`published\`, \`draftVersion\`, \`publishedVersion\`, \`publishedAt\`, \`createdAt\`, \`updatedAt\`)
   SELECT REPLACE(UUID(), '-', ''), gs.\`siteId\`, 'styles', gs.\`tokens\`, gs.\`tokens\`, 1, 1, NOW(3), NOW(3), NOW(3)
   FROM \`global_styles\` gs`,
];

const DROP_STATEMENTS: string[] = [
  `DROP TABLE IF EXISTS \`site_document_revisions\``,
  `DROP TABLE IF EXISTS \`site_documents\``,
];

export class SiteDocuments1700000001000 implements MigrationInterface {
  name = "SiteDocuments1700000001000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const statement of STATEMENTS) {
      await queryRunner.query(statement);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const statement of DROP_STATEMENTS) {
      await queryRunner.query(statement);
    }
  }
}