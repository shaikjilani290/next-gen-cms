import { Column, Entity, Index, PrimaryColumn } from "typeorm";

@Entity({ name: "themes" })
export class Theme {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Index("uq_themes_slug", { unique: true })
  @Column({ type: "varchar", length: 120 })
  slug: string;

  @Column({ type: "varchar", length: 160 })
  name: string;

  @Column({ type: "varchar", length: 500, default: "" })
  description: string;

  @Column({ type: "varchar", length: 80, default: "general" })
  category: string;

  @Column({ type: "varchar", length: 32, default: "free" })
  plan: "free" | "starter" | "professional" | "agency";

  @Column({ type: "boolean", default: false })
  bundled: boolean;

  @Column({ type: "boolean", default: true })
  isApproved: boolean;

  @Column({ type: "boolean", default: false })
  isPublic: boolean;

  @Column({ type: "char", length: 36, nullable: true })
  createdByOrganizationId: string | null;

  @Column({ type: "varchar", length: 500, nullable: true })
  previewImageUrl: string | null;

  @Column({ type: "int", default: 1 })
  latestVersion: number;

  @Column({ type: "datetime", precision: 3 })
  createdAt: Date;

  @Column({ type: "datetime", precision: 3 })
  updatedAt: Date;
}
