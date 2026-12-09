import { Column, Entity, Index, PrimaryColumn } from "typeorm";

@Index("uq_role_perms", ["roleSlug", "permissionSlug"], { unique: true })
@Entity({ name: "role_permissions" })
export class RolePermission {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Column({ type: "varchar", length: 32 })
  roleSlug: string;

  @Column({ type: "varchar", length: 64 })
  permissionSlug: string;
}
