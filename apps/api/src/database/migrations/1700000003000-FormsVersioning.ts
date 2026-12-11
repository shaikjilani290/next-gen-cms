import type { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Visual form builder foundation (P1-C1):
 *  - `forms` gains the ADR-018/020 versioning pattern: draft `fields` (JSON
 *    field definitions) beside a `publishedFields` snapshot, independent
 *    version counters, lifecycle `status`, publish metadata.
 *  - `form_revisions`: bounded history (newest 100 per form) snapshotting
 *    {fields, settings} on create/update/publish/restore.
 *  - The legacy normalized `form_fields` table is superseded by the JSON
 *    `fields` payload and retained unused (documented in KNOWN_ISSUES).
 *    Existing rows (if any) are backfilled into the JSON pair so nothing is
 *    lost; forms with backfilled fields start PUBLISHED when isActive.
 */
const ALTER_FORMS = `ALTER TABLE \`forms\`
  ADD COLUMN \`status\` varchar(16) NOT NULL DEFAULT 'draft',
  ADD COLUMN \`fields\` json NULL,
  ADD COLUMN \`publishedFields\` json NULL,
  ADD COLUMN \`draftVersion\` int NOT NULL DEFAULT '0',
  ADD COLUMN \`publishedVersion\` int NOT NULL DEFAULT '0',
  ADD COLUMN \`publishedAt\` datetime(3) NULL,
  ADD COLUMN \`updatedByUserId\` char(36) NULL`;

const CREATE_REVISIONS = `CREATE TABLE \`form_revisions\` (\`id\` char(36) NOT NULL, \`formId\` char(36) NOT NULL, \`revisionNumber\` int NOT NULL, \`content\` json NOT NULL, \`label\` varchar(200) NULL, \`changeKind\` varchar(24) NOT NULL DEFAULT 'update', \`createdByUserId\` char(36) NULL, \`createdAt\` datetime(3) NOT NULL, INDEX \`idx_form_revisions_form\` (\`formId\`), UNIQUE INDEX \`uq_form_revisions_number\` (\`formId\`, \`revisionNumber\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`;

const DROP_FORMS_COLUMNS = `ALTER TABLE \`forms\`
  DROP COLUMN \`status\`,
  DROP COLUMN \`fields\`,
  DROP COLUMN \`publishedFields\`,
  DROP COLUMN \`draftVersion\`,
  DROP COLUMN \`publishedVersion\`,
  DROP COLUMN \`publishedAt\`,
  DROP COLUMN \`updatedByUserId\``;

export class FormsVersioning1700000003000 implements MigrationInterface {
  name = "FormsVersioning1700000003000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(ALTER_FORMS);
    await queryRunner.query(CREATE_REVISIONS);

    // Backfill any legacy normalized fields into the JSON pair (defensive —
    // the forms feature is new, but seeds/imports may pre-date this table).
    const forms = await queryRunner.query(`SELECT \`id\`, \`isActive\` FROM \`forms\``);
    for (const form of forms as { id: string; isActive: number | boolean }[]) {
      const rows = await queryRunner.query(
        `SELECT \`fieldKey\`, \`type\`, \`label\`, \`required\`, \`options\`, \`helpText\`, \`sortOrder\` FROM \`form_fields\` WHERE \`formId\` = ? ORDER BY \`sortOrder\`, \`fieldKey\``,
        [form.id],
      );
      const fields = (rows as any[]).map((row) => {
        const field: Record<string, unknown> = {
          key: row.fieldKey,
          type: row.type,
          label: row.label,
          required: Boolean(row.required),
        };
        if (row.helpText) field.helpText = row.helpText;
        if (row.options) {
          const parsed = typeof row.options === "string" ? JSON.parse(row.options) : row.options;
          if (Array.isArray(parsed)) {
            field.options = parsed.map((option: unknown) =>
              typeof option === "string" ? { label: option, value: option } : option,
            );
          }
        }
        return field;
      });
      const published = Boolean(form.isActive);
      await queryRunner.query(
        `UPDATE \`forms\` SET \`fields\` = ?, \`publishedFields\` = ?, \`draftVersion\` = 1, \`publishedVersion\` = ?, \`status\` = ?, \`publishedAt\` = ? WHERE \`id\` = ?`,
        [
          JSON.stringify(fields),
          published ? JSON.stringify(fields) : null,
          published ? 1 : 0,
          published ? "published" : "draft",
          published ? new Date().toISOString().slice(0, 23).replace("T", " ") : null,
          form.id,
        ],
      );
      if (fields.length > 0) {
        await queryRunner.query(
          `INSERT INTO \`form_revisions\` (\`id\`, \`formId\`, \`revisionNumber\`, \`content\`, \`label\`, \`changeKind\`, \`createdAt\`) VALUES (REPLACE(UUID(), '-', ''), ?, 1, ?, 'backfill from form_fields', 'update', NOW(3))`,
          [form.id, JSON.stringify({ fields })],
        );
      }
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS \`form_revisions\``);
    await queryRunner.query(DROP_FORMS_COLUMNS);
  }
}