import { Column, Entity, Index, PrimaryColumn } from "typeorm";

@Entity({ name: "email_verifications" })
export class EmailVerification {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Index("idx_verify_user")
  @Column({ type: "char", length: 36 })
  userId: string;

  @Index("uq_verify_hash", { unique: true })
  @Column({ type: "varchar", length: 128 })
  tokenHash: string;

  @Column({ type: "datetime", nullable: true })
  verifiedAt: Date | null;

  @Column({ type: "datetime" })
  expiresAt: Date;

  @Column({ type: "datetime", precision: 3 })
  createdAt: Date;
}
