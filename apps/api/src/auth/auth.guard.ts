import "reflect-metadata";
import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from "@nestjs/common";
import type { Request } from "express";
import { TokenService } from "./token.service";
import { SessionService } from "./session.service";
import type { AuthenticatedUser } from "./types";

/**
 * Validates the bearer access token AND the backing session, so revoked or
 * logged-out sessions stop working immediately (not only when the JWT expires).
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly tokens: TokenService,
    private readonly sessions: SessionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request & { user?: AuthenticatedUser }>();
    const header = request.headers.authorization;
    if (!header || !header.startsWith("Bearer ")) {
      throw new UnauthorizedException({ code: "AUTH_REQUIRED", message: "Authentication required" });
    }
    const token = header.slice(7).trim();
    let claims;
    try {
      claims = this.tokens.verifyAccessToken(token);
    } catch {
      throw new UnauthorizedException({ code: "TOKEN_INVALID", message: "Access token is invalid or expired" });
    }
    if (!(await this.sessions.isSessionActive(claims.sid))) {
      throw new UnauthorizedException({ code: "SESSION_REVOKED", message: "Session has ended" });
    }
    request.user = {
      userId: claims.sub,
      email: claims.email,
      name: "",
      isSuperAdmin: Boolean(claims.adm),
      organizationId: claims.org ?? null,
      orgRole: claims.role ?? null,
      siteId: null,
      siteRole: null,
      sessionId: claims.sid,
      permissions: [],
    };
    return true;
  }
}

@Injectable()
export class OptionalAuthGuard implements CanActivate {
  constructor(private readonly required: JwtAuthGuard) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    if (!request.headers.authorization) return true;
    try {
      await this.required.canActivate(context);
    } catch {
      // Anonymous access is allowed on optional routes.
    }
    return true;
  }
}

