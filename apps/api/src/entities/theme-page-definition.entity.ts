import { Column, Entity, Index, PrimaryColumn } from "typeorm";

@Index("uq_theme_pages_slug", ["themeId", "slug"], { unique: true })
@Entity({ name: "theme_page_definitions" })
export class ThemePageDefinition {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Index("idx_theme_pages_theme")
  @Column({ type: "char", length: 36 })
  themeId: string;

  @Column({ type: "varchar", length: 191 })
  slug: string;

  @Column({ type: "varchar", length: 191 })
  title: string;

  @Column({ type: "boolean", default: false })
  isHomepage: boolean;

  @Column({ type: "varchar", length: 120, default: "standard" })
  layout: string;

  @Column({ type: "json" })
  content: Record<string, unknown>;

  @Column({ type: "json", nullable: true })
  seo: Record<string, unknown> | null;

  @Column({ type: "datetime", precision: 3 })
  createdAt: Date;
}
