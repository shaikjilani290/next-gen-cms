import "../load-env";
import "reflect-metadata";
import { randomUUID } from "node:crypto";
import type { QueryDeepPartialEntity } from "typeorm/query-builder/QueryPartialEntity";
import type { DeepPartial } from "typeorm";
import * as bcrypt from "bcrypt";
import { PERMISSIONS, PLAN_DEFINITIONS, ROLE_PERMISSIONS } from "@yourcms/shared-types";
import { serverEnv } from "@yourcms/config";
import dataSource from "./data-source";
import {
  Organization,
  OrganizationMember,
  PermissionEntity,
  Plan,
  Role,
  RolePermission,
  Site,
  SiteMember,
  Subscription,
  User,
} from "../entities";

/** Human readable descriptions for the permission catalogue (admin UI + docs). */
const PERMISSION_LABELS: Record<string, string> = {
  "org:read": "View organization settings and members",
  "org:manage": "Update organization profile and branding",
  "org:billing": "Manage subscription, plan and invoices",
  "site:create": "Create new websites",
  "site:read": "View website dashboards and content",
  "site:manage": "Update website settings, domains and themes",
  "site:delete": "Archive or delete websites",
  "page:read": "View pages and revisions",
  "page:write": "Create and edit pages (draft / review)",
  "page:publish": "Publish, schedule and revert pages",
  "theme:read": "Browse the theme gallery",
  "theme:activate": "Install a theme on a website",
  "plugin:read": "View installed plugins",
  "plugin:manage": "Install, configure and remove plugins",
  "media:read": "Browse the media library",
  "media:write": "Upload and organize media",
  "collection:read": "View collections and entries",
  "collection:write": "Create and edit collection entries",
  "form:read": "View forms and submissions",
  "form:write": "Build forms and edit submissions",
  "form:submit": "Public form submissions",
  "domain:manage": "Attach and verify custom domains",
  "member:manage": "Invite and manage team members",
  "analytics:read": "View site analytics",
  "platform:admin": "Platform super admin operations",
};

const ROLES: { slug: string; name: string; description: string; level: number }[] = [
  { slug: "super_admin", name: "Super admin", description: "Platform operator with access to every organization.", level: 100 },
  { slug: "owner", name: "Owner", description: "Organization owner: billing, members and every website.", level: 80 },
  { slug: "site_admin", name: "Site admin", description: "Runs one or more websites day to day.", level: 60 },
  { slug: "editor", name: "Editor", description: "Creates and edits content, cannot publish or manage billing.", level: 40 },
  { slug: "viewer", name: "Viewer", description: "Read-only access to websites and content.", level: 20 },
];

const DEMO_ORG = { name: "YourCMS Studio", slug: "studio" };
const DEMO_SITE = { name: "Studio website", slug: "studio" };

async function seedUsers() {
  const env = serverEnv();
  const accounts = [
    { email: env.seed.adminEmail, name: "Platform Admin", password: env.seed.adminPassword, isPlatformAdmin: true, role: "super_admin" },
    { email: env.seed.ownerEmail, name: "Studio Owner", password: env.seed.ownerPassword, isPlatformAdmin: false, role: "owner" },
    { email: env.seed.editorEmail, name: "Studio Editor", password: env.seed.editorPassword, isPlatformAdmin: false, role: "editor" },
  ];
  const created: { user: User; role: string }[] = [];
  for (const account of accounts) {
    if (!account.email || !account.password) continue;
    const email = account.email.toLowerCase();
    let user = await dataSource.getRepository(User).findOne({ where: { email } });
    if (!user) {
      const now = new Date();
      user = await dataSource.getRepository(User).save(
        dataSource.getRepository(User).create({
          id: randomUUID(),
          email,
          name: account.name,
          passwordHash: await bcrypt.hash(account.password, 12),
          status: "active",
          isPlatformAdmin: account.isPlatformAdmin,
          emailVerified: true,
          failedLoginCount: 0,
          locale: "en",
          preferences: null,
          createdAt: now,
          updatedAt: now,
        }),
      );
      console.log(`  + user ${email}`);
    } else {
      console.log(`  = user ${email} (already present)`);
    }
    created.push({ user, role: account.role });
  }
  return created;
}

async function seedRbac() {
  const permissions = dataSource.getRepository(PermissionEntity);
  for (const slug of PERMISSIONS) {
    const existing = await permissions.findOne({ where: { slug } });
    if (!existing) {
      await permissions.save(permissions.create({ id: randomUUID(), slug, description: PERMISSION_LABELS[slug] ?? slug }));
    }
  }
  const roles = dataSource.getRepository(Role);
  for (const role of ROLES) {
    const existing = await roles.findOne({ where: { slug: role.slug } });
    if (!existing) await roles.save(roles.create({ id: randomUUID(), ...role, isSystem: true }));
  }
  const rolePermissions = dataSource.getRepository(RolePermission);
  for (const [roleSlug, slugs] of Object.entries(ROLE_PERMISSIONS)) {
    for (const permissionSlug of slugs) {
      const existing = await rolePermissions.findOne({ where: { roleSlug, permissionSlug } });
      if (!existing) await rolePermissions.save(rolePermissions.create({ id: randomUUID(), roleSlug, permissionSlug }));
    }
  }
  console.log(`  + ${PERMISSIONS.length} permissions, ${ROLES.length} roles`);
}

async function seedPlans() {
  const plans = dataSource.getRepository<Plan>(Plan);
  for (const plan of PLAN_DEFINITIONS) {
    const existing = await plans.findOne({ where: { slug: plan.slug } });
    const values = {
      slug: plan.slug,
      name: plan.name,
      description: plan.description,
      priceMonthly: plan.priceMonthly.toFixed(2),
      currency: plan.currency,
      trialDays: plan.trialDays,
      entitlements: { ...plan.entitlements } as Record<string, unknown>,
      isPublic: plan.isPublic,
      sortOrder: plan.sortOrder,
      updatedAt: new Date(),
    };
    if (existing) {
      await plans.update({ id: existing.id }, values as QueryDeepPartialEntity<Plan>);
    } else {
      const created = plans.create({ id: randomUUID(), ...values, createdAt: new Date() });
      await plans.save(created as DeepPartial<Plan>);
    }
  }
  console.log(`  + ${PLAN_DEFINITIONS.length} plans`);
}

async function seedDemoOrganization(accounts: { user: User; role: string }[]) {
  const owner = accounts.find((row) => row.role === "owner") ?? accounts[0];
  if (!owner) return;
  const orgs = dataSource.getRepository(Organization);
  const now = new Date();
  let org = await orgs.findOne({ where: { slug: DEMO_ORG.slug } });
  if (!org) {
    org = await orgs.save(
      orgs.create({
        id: randomUUID(),
        name: DEMO_ORG.name,
        slug: DEMO_ORG.slug,
        website: null,
        industry: null,
        ownerUserId: owner.user.id,
        status: "active",
        settings: null,
        referralCode: null,
        createdAt: now,
        updatedAt: now,
      }),
    );
    console.log(`  + organization ${org.slug}`);
  }
  const members = dataSource.getRepository(OrganizationMember);
  for (const account of accounts) {
    const existing = await members.findOne({ where: { organizationId: org.id, userId: account.user.id } });
    if (!existing) {
      await members.save(
        members.create({
          id: randomUUID(),
          organizationId: org.id,
          userId: account.user.id,
          roleSlug: account.role,
          status: "active",
          invitedAt: null,
          invitedByUserId: null,
          inviteTokenHash: null,
          createdAt: now,
        }),
      );
    }
  }

  const plans = dataSource.getRepository(Plan);
  const plan = await plans.findOne({ where: { slug: "growth" } }) ?? await plans.findOne({ where: { slug: "free" } });
  if (plan) {
    const subscriptions = dataSource.getRepository(Subscription);
    const existing = await subscriptions.findOne({ where: { organizationId: org.id } });
    if (!existing) {
      await subscriptions.save(
        subscriptions.create({
          id: randomUUID(),
          organizationId: org.id,
          planId: plan.id,
          status: "active",
          trialEndsAt: null,
          currentPeriodEnd: null,
          provider: "local-mock",
          providerSubscriptionId: null,
          cancelAtPeriodEnd: false,
          createdAt: now,
          updatedAt: now,
        }),
      );
      console.log(`  + subscription ${org.slug} -> ${plan.slug}`);
    }
  }

  const sites = dataSource.getRepository(Site);
  let site = await sites.findOne({ where: { slug: DEMO_SITE.slug } });
  if (!site) {
    site = await sites.save(
      sites.create({
        id: randomUUID(),
        organizationId: org.id,
        name: DEMO_SITE.name,
        slug: DEMO_SITE.slug,
        category: "Agency",
        status: "draft",
        published: false,
        firstPublishedAt: null,
        lastPublishedAt: null,
        theme: null,
        contentVersion: 1,
        visibility: "private",
        description: "Seeded demo website for local development.",
        favicon: null,
        branding: null,
        createdAt: now,
        updatedAt: now,
        version: 1,
      }),
    );
    console.log(`  + site ${site.slug}`);
  }
  const siteMembers = dataSource.getRepository(SiteMember);
  for (const account of accounts) {
    const existing = await siteMembers.findOne({ where: { siteId: site.id, userId: account.user.id } });
    if (!existing) {
      await siteMembers.save(
        siteMembers.create({
          id: randomUUID(),
          siteId: site.id,
          userId: account.user.id,
          roleSlug: account.role === "editor" ? "editor" : "site_admin",
          status: "active",
          createdAt: now,
        }),
      );
    }
  }
}

/** Idempotent: re-running updates existing rows instead of duplicating them. */
export async function seed(): Promise<void> {
  const started = Date.now();
  if (!dataSource.isInitialized) await dataSource.initialize();
  console.log("Seeding database...");
  const accounts = await seedUsers();
  await seedRbac();
  await seedPlans();
  await seedDemoOrganization(accounts);
  await dataSource.destroy();
  console.log(`Seed complete in ${Date.now() - started}ms`);
  console.log("Sign in with:");
  const env = serverEnv();
  if (env.seed.adminEmail) console.log(`  super admin  ${env.seed.adminEmail} / ${env.seed.adminPassword}`);
  if (env.seed.ownerEmail) console.log(`  owner        ${env.seed.ownerEmail} / ${env.seed.ownerPassword}`);
  if (env.seed.editorEmail) console.log(`  editor       ${env.seed.editorEmail} / ${env.seed.editorPassword}`);
}

if (require.main === module) {
  seed().catch((error) => {
    console.error("Seed failed", error);
    process.exit(1);
  });
}
