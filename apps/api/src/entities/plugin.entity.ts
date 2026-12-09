import { Column, Entity, Index, PrimaryColumn } from "typeorm";

@Entity({ name: "plugins" })
export class Plugin {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Index("uq_plugins_slug", { unique: true })
  @Column({ type: "varchar", length: 120 })
  slug: string;

  @Column({ type: "varchar", length: 160 })
  name: string;

  @Column({ type: "varchar", length: 500, default: "" })
  description: string;

  @Column({ type: "varchar", length: 160, default: "" })
  author: string;

  @Column({ type: "varchar", length: 80, default: "general" })
  category: string;

  @Column({ type: "boolean", default: false })
  bundled: boolean;

  @Column({ type: "boolean", default: true })
  isApproved: boolean;

  @Column({ type: "boolean", default: false })
  isPublic: boolean;

  @Column({ type: "varchar", length: 32, default: "free" })
  plan: "free" | "starter" | "professional" | "agency";

  @Column({ type: "int", default: 1 })
  latestVersion: number;

  @Column({ type: "datetime", precision: 3 })
  createdAt: Date;

  @Column({ type: "datetime", precision: 3 })
  updatedAt: Date;
}

@Index("uq_plugin_version", ["pluginId", "version"], { unique: true })
@Entity({ name: "plugin_versions" })
export class PluginVersion {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Index("idx_plugin_versions_plugin")
  @Column({ type: "char", length: 36 })
  pluginId: string;

  @Column({ type: "int" })
  version: number;

  @Column({ type: "json" })
  manifest: Record<string, unknown>;

  @Column({ type: "datetime", precision: 3 })
  createdAt: Date;
}
