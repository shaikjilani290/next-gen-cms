import { Column, Entity, Index, OneToMany, PrimaryColumn } from "typeorm";

@Entity({ name: "organizations" })
export class Organization {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Column({ type: "varchar", length: 160 })
  name: string;

  @Index("uq_organizations_slug", { unique: true })
  @Column({ type: "varchar", length: 63 })
  slug: string;

  @Column({ type: "varchar", length: 255, nullable: true })
  website: string | null;

  @Column({ type: "varchar", length: 80, nullable: true })
  industry: string | null;

  @Column({ type: "char", length: 36, nullable: true })
  ownerUserId: string | null;

  @Column({ type: "varchar", length: 40, default: "active" })
  status: "active" | "suspended" | "archived";

  @Column({ type: "json", nullable: true })
  settings: Record<string, unknown> | null;

  @Column({ type: "varchar", length: 64, nullable: true })
  referralCode: string | null;

  @Column({ type: "datetime", precision: 3 })
  createdAt: Date;

  @Column({ type: "datetime", precision: 3 })
  updatedAt: Date;

  @Column({ type: "datetime", precision: 3, nullable: true })
  deletedAt: Date | null;
}
