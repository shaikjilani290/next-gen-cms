import { Column, Entity, Index, PrimaryColumn } from "typeorm";

@Entity({ name: "password_reset_tokens" })
export class PasswordResetToken {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Index("idx_reset_user")
  @Column({ type: "char", length: 36 })
  userId: string;

  @Index("uq_reset_hash", { unique: true })
  @Column({ type: "varchar", length: 128 })
  tokenHash: string;

  @Column({ type: "datetime", nullable: true })
  usedAt: Date | null;

  @Column({ type: "datetime" })
  expiresAt: Date;

  @Column({ type: "datetime", precision: 3 })
  createdAt: Date;
}
