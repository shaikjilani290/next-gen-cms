import { Column, Entity, Index, PrimaryColumn } from "typeorm";

@Entity({ name: "site_members" })
export class SiteMember {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Index("idx_site_members_site")
  @Column({ type: "char", length: 36 })
  siteId: string;

  @Column({ type: "char", length: 36 })
  userId: string;

  @Column({ type: "varchar", length: 32, default: "editor" })
  roleSlug: string;

  @Column({ type: "varchar", length: 32, default: "active" })
  status: "active" | "invited" | "removed";

  @Column({ type: "datetime", precision: 3 })
  createdAt: Date;
}
