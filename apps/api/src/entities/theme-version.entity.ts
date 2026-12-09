import { Column, Entity, Index, PrimaryColumn } from "typeorm";

/** An immutable snapshot of a full theme package (all JSON files). */
@Index("uq_theme_version", ["themeId", "version"], { unique: true })
@Entity({ name: "theme_versions" })
export class ThemeVersion {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Index("idx_theme_versions_theme")
  @Column({ type: "char", length: 36 })
  themeId: string;

  @Column({ type: "int" })
  version: number;

  @Column({ type: "varchar", length: 40 })
  semver: string;

  @Column({ type: "json" })
  package: Record<string, unknown>;

  @Column({ type: "json", nullable: true })
  tokens: Record<string, unknown> | null;

  @Column({ type: "char", length: 36, nullable: true })
  createdByUserId: string | null;

  @Column({ type: "varchar", length: 24, default: "import" })
  source: "bundled" | "import" | "duplicate";

  @Column({ type: "datetime", precision: 3 })
  createdAt: Date;
}
