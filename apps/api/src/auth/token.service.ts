import { Injectable } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { serverEnv } from "@yourcms/config";

export interface AccessTokenClaims {
  sub: string;
  sid: string;
  email: string;
  adm: boolean;
  org: string | null;
  role: string | null;
  typ: "access";
}

@Injectable()
export class TokenService {
  private readonly cfg = serverEnv().auth;

  constructor(private readonly jwt: JwtService) {}

  signAccessToken(claims: Omit<AccessTokenClaims, "typ">): string {
    return this.jwt.sign(
      { ...claims, typ: "access" },
      { secret: this.cfg.accessSecret, expiresIn: this.cfg.accessTtl, issuer: "yourcms-api" },
    );
  }

  verifyAccessToken(token: string): AccessTokenClaims {
    const payload = this.jwt.verify<AccessTokenClaims>(token, {
      secret: this.cfg.accessSecret,
      issuer: "yourcms-api",
    });
    if (payload.typ !== "access") throw new Error("invalid token type");
    return payload;
  }

  /** Opaque, high-entropy refresh token. Only its sha256 hash is stored. */
  createRefreshToken(): { raw: string; hash: string; id: string } {
    const raw = `${randomUUID()}.${randomBytes(48).toString("base64url")}`;
    return { raw, hash: TokenService.hash(raw), id: randomUUID() };
  }

  createOpaqueToken(): { raw: string; hash: string } {
    const raw = randomBytes(32).toString("base64url");
    return { raw, hash: TokenService.hash(raw) };
  }

  static hash(value: string): string {
    return createHash("sha256").update(value).digest("hex");
  }

  refreshExpiry(rememberMe: boolean): Date {
    const days = rememberMe ? this.cfg.rememberTtlDays : this.cfg.refreshTtlDays;
    return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  }

  get accessTtlSeconds(): number {
    return this.cfg.accessTtl;
  }
}
