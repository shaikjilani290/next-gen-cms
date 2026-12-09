import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from "typeorm";
import { User } from "./user.entity";

@Entity({ name: "user_sessions" })
export class UserSession {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Index("idx_sessions_user")
  @Column({ type: "char", length: 36 })
  userId: string;

  @ManyToOne(() => User, { onDelete: "CASCADE" })
  @JoinColumn({ name: "userId" })
  user: User;

  @Column({ type: "varchar", length: 255, nullable: true })
  userAgent: string | null;

  @Column({ type: "varchar", length: 64, nullable: true })
  ipAddress: string | null;

  @Column({ type: "boolean", default: false })
  rememberMe: boolean;

  @Column({ type: "datetime", nullable: true })
  revokedAt: Date | null;

  @Column({ type: "datetime", nullable: true })
  lastUsedAt: Date | null;

  @Column({ type: "datetime", precision: 3 })
  createdAt: Date;
}
