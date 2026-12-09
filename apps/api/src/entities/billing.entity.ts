import { Column, Entity, Index, PrimaryColumn } from "typeorm";

@Entity({ name: "plans" })
export class Plan {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Index("uq_plans_slug", { unique: true })
  @Column({ type: "varchar", length: 48 })
  slug: string;

  @Column({ type: "varchar", length: 120 })
  name: string;

  @Column({ type: "varchar", length: 500, default: "" })
  description: string;

  @Column({ type: "decimal", precision: 10, scale: 2, default: 0 })
  priceMonthly: string;

  @Column({ type: "varchar", length: 8, default: "USD" })
  currency: string;

  @Column({ type: "int", default: 0 })
  trialDays: number;

  @Column({ type: "json" })
  entitlements: Record<string, unknown>;

  @Column({ type: "boolean", default: true })
  isPublic: boolean;

  @Column({ type: "int", default: 0 })
  sortOrder: number;

  @Column({ type: "datetime", precision: 3 })
  createdAt: Date;

  @Column({ type: "datetime", precision: 3 })
  updatedAt: Date;
}

@Entity({ name: "subscriptions" })
export class Subscription {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Index("uq_subscriptions_org", { unique: true })
  @Column({ type: "char", length: 36 })
  organizationId: string;

  @Column({ type: "char", length: 36 })
  planId: string;

  @Column({ type: "varchar", length: 24, default: "trialing" })
  status: "trialing" | "active" | "past_due" | "canceled" | "paused";

  @Column({ type: "datetime", nullable: true })
  trialEndsAt: Date | null;

  @Column({ type: "datetime", nullable: true })
  currentPeriodEnd: Date | null;

  @Column({ type: "varchar", length: 32, default: "local-mock" })
  provider: string;

  @Column({ type: "varchar", length: 191, nullable: true })
  providerSubscriptionId: string | null;

  @Column({ type: "boolean", default: false })
  cancelAtPeriodEnd: boolean;

  @Column({ type: "datetime", precision: 3 })
  createdAt: Date;

  @Column({ type: "datetime", precision: 3 })
  updatedAt: Date;
}

@Index("uq_usage_org_metric_period", ["organizationId", "metric", "periodStart"], { unique: true })
@Entity({ name: "usage_records" })
export class UsageRecord {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Column({ type: "char", length: 36 })
  organizationId: string;

  @Column({ type: "varchar", length: 48 })
  metric: string;

  @Column({ type: "bigint", default: 0 })
  quantity: string;

  @Column({ type: "date" })
  periodStart: string;

  @Column({ type: "datetime", precision: 3 })
  updatedAt: Date;
}

@Entity({ name: "billing_events" })
export class BillingEvent {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Index("idx_billing_org")
  @Column({ type: "char", length: 36, nullable: true })
  organizationId: string | null;

  @Column({ type: "varchar", length: 64 })
  type: string;

  @Column({ type: "varchar", length: 32 })
  provider: string;

  @Column({ type: "varchar", length: 191, nullable: true })
  externalId: string | null;

  @Column({ type: "json" })
  payload: Record<string, unknown>;

  @Column({ type: "varchar", length: 24, default: "received" })
  status: "received" | "processed" | "failed" | "ignored";

  @Column({ type: "datetime", precision: 3 })
  createdAt: Date;
}

@Entity({ name: "coupons" })
export class Coupon {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Index("uq_coupons_code", { unique: true })
  @Column({ type: "varchar", length: 64 })
  code: string;

  @Column({ type: "varchar", length: 32, default: "percent" })
  kind: "percent" | "amount" | "trial_days";

  @Column({ type: "decimal", precision: 10, scale: 2, default: 0 })
  value: string;

  @Column({ type: "int", default: 0 })
  maxRedemptions: number;

  @Column({ type: "int", default: 0 })
  redemptions: number;

  @Column({ type: "datetime", nullable: true })
  expiresAt: Date | null;

  @Column({ type: "boolean", default: true })
  isActive: boolean;
}
