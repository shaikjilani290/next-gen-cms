import { Column, Entity, Index, PrimaryColumn } from "typeorm";

@Entity({ name: "roles" })
export class Role {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Index("uq_roles_slug", { unique: true })
  @Column({ type: "varchar", length: 32 })
  slug: string;

  @Column({ type: "varchar", length: 80 })
  name: string;

  @Column({ type: "varchar", length: 255, nullable: true })
  description: string | null;

  @Column({ type: "tinyint", default: 0 })
  level: number;

  @Column({ type: "boolean", default: false })
  isSystem: boolean;
}
