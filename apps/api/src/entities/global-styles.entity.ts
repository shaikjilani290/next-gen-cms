import { Column, Entity, Index, PrimaryColumn } from "typeorm";

/** Site-wide design tokens + global styles (one row per site). */
@Entity({ name: "global_styles" })
export class GlobalStyles {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Index("uq_global_styles_site", { unique: true })
  @Column({ type: "char", length: 36 })
  siteId: string;

  @Column({ type: "json" })
  tokens: Record<string, unknown>;

  @Column({ type: "json", nullable: true })
  globalCss: Record<string, unknown> | null;

  @Column({ type: "json", nullable: true })
  typography: Record<string, unknown> | null;

  @Column({ type: "datetime", precision: 3 })
  updatedAt: Date;
}
