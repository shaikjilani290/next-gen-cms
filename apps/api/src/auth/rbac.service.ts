import { ForbiddenException, Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { In, Repository } from "typeorm";
import { Permission, ROLE_PERMISSIONS } from "@yourcms/shared-types";
import { OrganizationMember } from "../entities";

/**
 * Role-based access control. System roles are compiled in; the database tables
 * (roles / permissions / role_permissions) stay in sync for administration and
 * auditing, and future custom roles layer on top.
 */
@Injectable()
export class RbacService {
  constructor(
    @InjectRepository(OrganizationMember)
    private readonly members: Repository<OrganizationMember>,
  ) {}

  static permissionsForRole(roleSlug: string | null | undefined): Permission[] {
    if (!roleSlug) return [];
    return ROLE_PERMISSIONS[roleSlug] ?? [];
  }

  static can(roleSlug: string | null | undefined, permission: Permission): boolean {
    return RbacService.permissionsForRole(roleSlug).includes(permission);
  }

  assertCan(roleSlug: string | null | undefined, permission: Permission): void {
    if (!RbacService.can(roleSlug, permission)) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        message: `Your role (${roleSlug ?? "none"}) lacks the "${permission}" permission`,
      });
    }
  }

  async orgRolesForUser(userId: string): Promise<Record<string, string>> {
    const rows = await this.members.find({
      where: { userId, status: In(["active", "invited"]) },
      select: ["organizationId", "roleSlug"],
    });
    const map: Record<string, string> = {};
    for (const row of rows) map[row.organizationId] = row.roleSlug;
    return map;
  }
}
