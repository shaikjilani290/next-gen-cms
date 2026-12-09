import { Column, Entity, Index, PrimaryColumn } from "typeorm";

@Index("uq_org_members_org_user", ["organizationId", "userId"], { unique: true })
@Entity({ name: "organization_members" })
export class OrganizationMember {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Index("idx_org_members_user")
  @Column({ type: "char", length: 36 })
  userId: string;

  @Column({ type: "char", length: 36 })
  organizationId: string;

  @Column({ type: "varchar", length: 32, default: "viewer" })
  roleSlug: string;

  @Column({ type: "varchar", length: 32, default: "active" })
  status: "active" | "invited" | "removed";

  @Column({ type: "datetime", nullable: true })
  invitedAt: Date | null;

  @Column({ type: "char", length: 36, nullable: true })
  invitedByUserId: string | null;

  @Column({ type: "varchar", length: 128, nullable: true })
  inviteTokenHash: string | null;

  @Column({ type: "datetime", precision: 3 })
  createdAt: Date;
}
