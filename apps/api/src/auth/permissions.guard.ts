import { CanActivate, ExecutionContext, ForbiddenException, Injectable, SetMetadata } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Permission } from "@yourcms/shared-types";
import type { AuthenticatedUser } from "./types";
import { RbacService } from "./rbac.service";

export const PERMISSIONS_KEY = "required_permissions";

/**
 * Require one or more permissions (all must hold). Combined with
 * `@Tenant()` from the tenants module, tenant membership is verified first
 * and the effective role is resolved from the database, never from the token.
 */
export const RequirePermissions = (...permissions: Permission[]) => SetMetadata(PERMISSIONS_KEY, permissions);

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<Permission[]>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) return true;
    const request = context.switchToHttp().getRequest<{ user?: AuthenticatedUser }>();
    const user = request.user;
    if (!user) throw new ForbiddenException({ code: "AUTH_REQUIRED", message: "Authentication required" });
    if (user.isSuperAdmin) return true;
    const granted = new Set(user.permissions.length > 0 ? user.permissions : RbacService.permissionsForRole(user.orgRole));
    const missing = required.filter((permission) => !granted.has(permission));
    if (missing.length > 0) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        message: `Missing permission(s): ${missing.join(", ")}`,
      });
    }
    return true;
  }
}
