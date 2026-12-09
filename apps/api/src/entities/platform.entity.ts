import { Column, Entity, Index, PrimaryColumn } from "typeorm";

@Entity({ name: "notifications" })
export class Notification {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Index("idx_notifications_user")
  @Column({ type: "char", length: 36 })
  userId: string;

  @Column({ type: "char", length: 36, nullable: true })
  organizationId: string | null;

  @Column({ type: "varchar", length: 48 })
  type: string;

  @Column({ type: "varchar", length: 200 })
  title: string;

  @Column({ type: "varchar", length: 1000, default: "" })
  body: string;

  @Column({ type: "varchar", length: 500, nullable: true })
  link: string | null;

  @Column({ type: "datetime", nullable: true })
  readAt: Date | null;

  @Column({ type: "datetime", precision: 3 })
  createdAt: Date;
}

@Entity({ name: "feature_flags" })
export class FeatureFlag {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Index("uq_feature_flags_slug", { unique: true })
  @Column({ type: "varchar", length: 64 })
  slug: string;

  @Column({ type: "varchar", length: 255, default: "" })
  description: string;

  @Column({ type: "boolean", default: false })
  enabled: boolean;

  @Column({ type: "json", nullable: true })
  metadata: Record<string, unknown> | null;

  @Column({ type: "datetime", precision: 3 })
  updatedAt: Date;
}

@Entity({ name: "audit_logs" })
export class AuditLog {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Index("idx_audit_user")
  @Column({ type: "char", length: 36, nullable: true })
  actorUserId: string | null;

  @Index("idx_audit_org")
  @Column({ type: "char", length: 36, nullable: true })
  organizationId: string | null;

  @Index("idx_audit_site")
  @Column({ type: "char", length: 36, nullable: true })
  siteId: string | null;

  @Column({ type: "varchar", length: 64 })
  action: string;

  @Column({ type: "varchar", length: 64, nullable: true })
  resourceType: string | null;

  @Column({ type: "varchar", length: 64, nullable: true })
  resourceId: string | null;

  @Column({ type: "json", nullable: true })
  metadata: Record<string, unknown> | null;

  @Column({ type: "varchar", length: 64, nullable: true })
  ipAddress: string | null;

  @Index("idx_audit_created")
  @Column({ type: "datetime", precision: 3 })
  createdAt: Date;
}

@Entity({ name: "platform_settings" })
export class PlatformSetting {
  @PrimaryColumn({ type: "varchar", length: 64 })
  key: string;

  @Column({ type: "json" })
  value: Record<string, unknown>;

  @Column({ type: "datetime", precision: 3 })
  updatedAt: Date;
}

@Index("idx_analytics_site_day", ["siteId", "day"])
@Entity({ name: "platform_analytics_events" })
export class AnalyticsEvent {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Column({ type: "char", length: 36 })
  siteId: string;

  @Column({ type: "date" })
  day: string;

  @Column({ type: "varchar", length: 255 })
  path: string;

  @Column({ type: "varchar", length: 16, default: "view" })
  kind: "view" | "form_submission";

  @Column({ type: "int", default: 1 })
  count: number;

  @Column({ type: "varchar", length: 255, nullable: true })
  referrer: string | null;

  @Column({ type: "varchar", length: 64, nullable: true })
  country: string | null;

  @Column({ type: "datetime", precision: 3 })
  updatedAt: Date;
}

@Entity({ name: "feedback_submissions" })
export class FeedbackSubmission {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Column({ type: "char", length: 36, nullable: true })
  userId: string | null;

  @Column({ type: "varchar", length: 32, default: "feedback" })
  kind: "feedback" | "feature_request" | "bug";

  @Column({ type: "varchar", length: 200 })
  subject: string;

  @Column({ type: "text" })
  message: string;

  @Column({ type: "varchar", length: 24, default: "open" })
  status: "open" | "reviewing" | "planned" | "done" | "closed";

  @Column({ type: "datetime", precision: 3 })
  createdAt: Date;
}

@Entity({ name: "referrals" })
export class Referral {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Index("idx_referrals_code")
  @Column({ type: "varchar", length: 64 })
  code: string;

  @Column({ type: "varchar", length: 255 })
  email: string;

  @Column({ type: "char", length: 36, nullable: true })
  convertedOrganizationId: string | null;

  @Column({ type: "datetime", precision: 3 })
  createdAt: Date;
}
