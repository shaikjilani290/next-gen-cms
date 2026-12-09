import { Column, Entity, Index, PrimaryColumn } from "typeorm";

@Index("uq_site_settings_key", ["siteId", "key"], { unique: true })
@Entity({ name: "site_settings" })
export class SiteSetting {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  /** Unique per site: general | seo | analytics | forms | publishing | branding */
  @Column({ type: "char", length: 36 })
  siteId: string;

  @Column({ type: "varchar", length: 64 })
  key: string;

  @Column({ type: "json" })
  value: Record<string, unknown>;

  @Column({ type: "datetime", precision: 3 })
  updatedAt: Date;
}
