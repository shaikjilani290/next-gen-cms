import { Column, Entity, Index, PrimaryColumn } from "typeorm";

/** Reusable section templates a theme ships (left panel "Templates"). */
@Entity({ name: "theme_templates" })
export class ThemeTemplate {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Index("idx_theme_templates_theme")
  @Column({ type: "char", length: 36 })
  themeId: string;

  @Column({ type: "varchar", length: 120 })
  slug: string;

  @Column({ type: "varchar", length: 160 })
  name: string;

  @Column({ type: "varchar", length: 80, default: "section" })
  category: string;

  @Column({ type: "json" })
  blocks: unknown[];

  @Column({ type: "datetime", precision: 3 })
  createdAt: Date;
}
