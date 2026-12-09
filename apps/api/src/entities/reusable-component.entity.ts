import { Column, Entity, Index, PrimaryColumn } from "typeorm";

@Entity({ name: "reusable_components" })
export class ReusableComponent {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Index("idx_components_site")
  @Column({ type: "char", length: 36 })
  siteId: string;

  @Column({ type: "varchar", length: 160 })
  name: string;

  @Column({ type: "varchar", length: 191, nullable: true })
  description: string | null;

  @Column({ type: "json" })
  blocks: unknown[];

  @Column({ type: "char", length: 36, nullable: true })
  createdByUserId: string | null;

  @Column({ type: "datetime", precision: 3 })
  createdAt: Date;

  @Column({ type: "datetime", precision: 3 })
  updatedAt: Date;
}
