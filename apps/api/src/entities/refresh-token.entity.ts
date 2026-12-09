import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from "typeorm";
import { UserSession } from "./session.entity";

@Entity({ name: "refresh_tokens" })
export class RefreshToken {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Index("idx_refresh_session")
  @Column({ type: "char", length: 36 })
  sessionId: string;

  @ManyToOne(() => UserSession, { onDelete: "CASCADE" })
  @JoinColumn({ name: "sessionId" })
  session: UserSession;

  /** sha256 hash of the opaque refresh token; the raw value is never stored. */
  @Index("uq_refresh_hash", { unique: true })
  @Column({ type: "varchar", length: 128 })
  tokenHash: string;

  @Column({ type: "char", length: 36, nullable: true })
  replacedByTokenId: string | null;

  @Column({ type: "datetime", nullable: true })
  revokedAt: Date | null;

  @Column({ type: "datetime", nullable: true })
  usedAt: Date | null;

  @Column({ type: "datetime" })
  expiresAt: Date;

  @Column({ type: "datetime", precision: 3 })
  createdAt: Date;
}
