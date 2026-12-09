import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Request } from "express";
import { IsNull, Repository } from "typeorm";
import { Organization, OrganizationMember } from "../entities";
import type { AuthenticatedUser } from "../auth/types";

export interface OrgContext {
  organization: Organization;
  role: string;
  membershipId: string | null;
}

@Injectable()
export class OrganizationContextGuard implements CanActivate {
  constructor(
    @InjectRepository(Organization) private readonly orgs: Repository<Organization>,
    @InjectRepository(OrganizationMember) private readonly members: Repository<OrganizationMember>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request & { user?: AuthenticatedUser; orgContext?: OrgContext }>();
    const user = request.user;
    if (!user) throw new ForbiddenException({ code: "AUTH_REQUIRED", message: "Authentication required" });
    const orgId = String(request.params.organizationId ?? request.params.orgId ?? "");
    if (!/^[0-9a-f-]{36}$/i.test(orgId)) {
      throw new NotFoundException({ code: "ORG_NOT_FOUND", message: "Organization not found" });
    }
    const organization = await this.orgs.findOne({ where: { id: orgId, deletedAt: IsNull() } });
    if (!organization) throw new NotFoundException({ code: "ORG_NOT_FOUND", message: "Organization not found" });
    if (user.isSuperAdmin) {
      request.orgContext = { organization, role: "super_admin", membershipId: null };
      return true;
    }
    const membership = await this.members.findOne({ where: { organizationId: orgId, userId: user.userId, status: "active" } });
    if (!membership) throw new NotFoundException({ code: "ORG_NOT_FOUND", message: "Organization not found" });
    request.orgContext = { organization, role: membership.roleSlug, membershipId: membership.id };
    return true;
  }
}

export const CurrentOrganization = createParamDecorator((_data: unknown, ctx: ExecutionContext): OrgContext => {
  const request = ctx.switchToHttp().getRequest<{ orgContext: OrgContext }>();
  return request.orgContext;
});

