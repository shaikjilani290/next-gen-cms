import { Column, Entity, Index, PrimaryColumn } from "typeorm";

@Index("uq_revisions_page_number", ["pageId", "revisionNumber"], { unique: true })
@Entity({ name: "page_revisions" })
export class PageRevision {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Index("idx_revisions_page")
  @Column({ type: "char", length: 36 })
  pageId: string;

  @Column({ type: "int" })
  revisionNumber: number;

  @Column({ type: "json" })
  content: Record<string, unknown>;

  @Column({ type: "varchar", length: 200, nullable: true })
  label: string | null;

  @Column({ type: "varchar", length: 24, default: "autosave" })
  kind: "autosave" | "manual" | "publish" | "restore" | "theme_activation" | "import";

  @Column({ type: "char", length: 36, nullable: true })
  createdByUserId: string | null;

  @Column({ type: "datetime", precision: 3 })
  createdAt: Date;
}
