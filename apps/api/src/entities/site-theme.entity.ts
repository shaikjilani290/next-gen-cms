import { Column, Entity, Index, PrimaryColumn } from "typeorm";

/** Active theme binding for a site, plus the editable header/footer selections. */
@Entity({ name: "site_themes" })
export class SiteTheme {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Index("uq_site_themes_site", { unique: true })
  @Column({ type: "char", length: 36 })
  siteId: string;

  @Column({ type: "char", length: 36, nullable: true })
  themeId: string | null;

  @Column({ type: "int", nullable: true })
  themeVersion: number | null;

  @Column({ type: "varchar", length: 120, nullable: true })
  headerRef: string | null;

  @Column({ type: "varchar", length: 120, nullable: true })
  footerRef: string | null;

  @Column({ type: "json", nullable: true })
  layouts: Record<string, unknown> | null;

  @Column({ type: "json", nullable: true })
  headerOverride: Record<string, unknown> | null;

  @Column({ type: "json", nullable: true })
  footerOverride: Record<string, unknown> | null;

  @Column({ type: "datetime", nullable: true })
  activatedAt: Date | null;

  @Column({ type: "char", length: 36, nullable: true })
  activatedByUserId: string | null;

  @Column({ type: "datetime", precision: 3 })
  createdAt: Date;

  @Column({ type: "datetime", precision: 3 })
  updatedAt: Date;
}
