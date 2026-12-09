import { Column, Entity, Index, PrimaryColumn } from "typeorm";

@Entity({ name: "site_domains" })
export class SiteDomain {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Index("idx_domains_site")
  @Column({ type: "char", length: 36 })
  siteId: string;

  @Index("uq_domains_hostname", { unique: true })
  @Column({ type: "varchar", length: 253 })
  hostname: string;

  @Column({ type: "varchar", length: 32, default: "pending" })
  status: "pending" | "verifying" | "verified" | "failed" | "redirect";

  @Column({ type: "varchar", length: 128, nullable: true })
  verificationToken: string | null;

  @Column({ type: "datetime", nullable: true })
  verifiedAt: Date | null;

  @Column({ type: "datetime", nullable: true })
  lastCheckedAt: Date | null;

  @Column({ type: "boolean", default: false })
  isPrimary: boolean;

  @Column({ type: "boolean", default: false })
  redirectToPrimary: boolean;

  @Column({ type: "boolean", default: false })
  sslConfigured: boolean;

  @Column({ type: "datetime", precision: 3 })
  createdAt: Date;

  @Column({ type: "datetime", precision: 3 })
  updatedAt: Date;
}
