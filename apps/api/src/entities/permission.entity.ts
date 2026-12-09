import { Column, Entity, Index, PrimaryColumn } from "typeorm";

@Entity({ name: "permissions" })
export class PermissionEntity {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Index("uq_permissions_slug", { unique: true })
  @Column({ type: "varchar", length: 64 })
  slug: string;

  @Column({ type: "varchar", length: 120 })
  description: string;
}
