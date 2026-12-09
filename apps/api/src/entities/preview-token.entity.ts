import { Column, Entity, Index, PrimaryColumn } from "typeorm";

@Entity({ name: "preview_tokens" })
export class PreviewToken {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Index("idx_preview_tokens_site")
  @Column({ type: "char", length: 36 })
  siteId: string;

  @Column({ type: "char", length: 36, nullable: true })
  pageId: string | null;

  @Index("uq_preview_tokens_hash", { unique: true })
  @Column({ type: "varchar", length: 128 })
  tokenHash: string;

  @Column({ type: "datetime" })
  expiresAt: Date;

  @Column({ type: "datetime", nullable: true })
  revokedAt: Date | null;

  @Column({ type: "char", length: 36, nullable: true })
  createdByUserId: string | null;

  @Column({ type: "datetime", precision: 3 })
  createdAt: Date;
}
