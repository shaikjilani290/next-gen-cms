import { Column, Entity, Index, PrimaryColumn } from "typeorm";

@Entity({ name: "sites" })
export class Site {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Index("idx_sites_org")
  @Column({ type: "char", length: 36 })
  organizationId: string;

  @Column({ type: "varchar", length: 160 })
  name: string;

  /** Unique platform subdomain slug. */
  @Index("uq_sites_slug", { unique: true })
  @Column({ type: "varchar", length: 63 })
  slug: string;

  @Column({ type: "varchar", length: 80, nullable: true })
  category: string | null;

  @Column({ type: "varchar", length: 40, default: "draft" })
  status: "draft" | "live" | "suspended" | "archived";

  @Column({ type: "boolean", default: false })
  published: boolean;

  @Column({ type: "datetime", nullable: true })
  firstPublishedAt: Date | null;

  @Column({ type: "datetime", nullable: true })
  lastPublishedAt: Date | null;

  @Column({ type: "json", nullable: true })
  theme: { themeId?: string; headerId?: string; footerId?: string; layout?: string } | null;

  @Column({ type: "int", default: 1 })
  contentVersion: number;

  @Column({ type: "varchar", length: 40, default: "private" })
  visibility: "public" | "private" | "demo";

  @Column({ type: "text", nullable: true })
  description: string | null;

  @Column({ type: "json", nullable: true })
  favicon: { mediaId?: string; url?: string } | null;

  @Column({ type: "json", nullable: true })
  branding: { logoUrl?: string; showPlatformBranding?: boolean } | null;

  @Column({ type: "datetime", precision: 3 })
  createdAt: Date;

  @Column({ type: "datetime", precision: 3 })
  updatedAt: Date;

  @Column({ type: "datetime", precision: 3, nullable: true })
  deletedAt: Date | null;

  @Column({ type: "int", default: 1 })
  version: number;
}
