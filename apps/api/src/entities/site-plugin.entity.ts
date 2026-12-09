import { Column, Entity, Index, PrimaryColumn } from "typeorm";

@Index("uq_site_plugins", ["siteId", "pluginSlug"], { unique: true })
@Entity({ name: "site_plugins" })
export class SitePlugin {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Column({ type: "char", length: 36 })
  siteId: string;

  @Column({ type: "varchar", length: 120 })
  pluginSlug: string;

  @Column({ type: "int", default: 1 })
  version: number;

  @Column({ type: "boolean", default: false })
  isActive: boolean;

  @Column({ type: "datetime", nullable: true })
  activatedAt: Date | null;

  @Column({ type: "datetime", nullable: true })
  deactivatedAt: Date | null;

  @Column({ type: "char", length: 36, nullable: true })
  activatedByUserId: string | null;

  @Column({ type: "datetime", precision: 3 })
  createdAt: Date;

  @Column({ type: "datetime", precision: 3 })
  updatedAt: Date;
}

@Index("uq_plugin_settings", ["siteId", "pluginSlug"], { unique: true })
@Entity({ name: "plugin_settings" })
export class PluginSetting {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Column({ type: "char", length: 36 })
  siteId: string;

  @Column({ type: "varchar", length: 120 })
  pluginSlug: string;

  @Column({ type: "json" })
  settings: Record<string, unknown>;

  @Column({ type: "datetime", precision: 3 })
  updatedAt: Date;
}
