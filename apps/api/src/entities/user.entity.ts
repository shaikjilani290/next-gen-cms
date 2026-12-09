import { Column, Entity, Index, PrimaryColumn } from "typeorm";

export type UserStatus = "active" | "invited" | "suspended" | "deleted";

@Entity({ name: "users" })
export class User {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Index("uq_users_email", { unique: true })
  @Column({ type: "varchar", length: 255 })
  email: string;

  @Column({ type: "varchar", length: 120 })
  name: string;

  @Column({ type: "varchar", length: 255, nullable: true, select: false })
  passwordHash: string | null;

  @Column({ type: "varchar", length: 40, default: "active" })
  status: UserStatus;

  @Column({ type: "boolean", default: false })
  isPlatformAdmin: boolean;

  @Column({ type: "boolean", default: false })
  emailVerified: boolean;

  @Column({ type: "datetime", nullable: true })
  lastLoginAt: Date | null;

  @Column({ type: "tinyint", default: 0 })
  failedLoginCount: number;

  @Column({ type: "varchar", length: 120, nullable: true })
  locale: string | null;

  @Column({ type: "json", nullable: true })
  preferences: Record<string, unknown> | null;

  @Column({ type: "datetime", precision: 3 })
  createdAt: Date;

  @Column({ type: "datetime", precision: 3 })
  updatedAt: Date;

  @Column({ type: "datetime", precision: 3, nullable: true })
  deletedAt: Date | null;
}
