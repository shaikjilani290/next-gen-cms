import { Injectable, UnauthorizedException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { randomUUID } from "node:crypto";
import { RefreshToken, UserSession } from "../entities";
import { TokenService } from "./token.service";

export interface IssuedRefreshToken {
  refreshToken: string;
  sessionId: string;
  expiresAt: Date;
}

/**
 * Sessions + refresh-token rotation with reuse detection: presenting a token
 * that was already consumed revokes the whole session family.
 */
@Injectable()
export class SessionService {
  constructor(
    @InjectRepository(UserSession) private readonly sessions: Repository<UserSession>,
    @InjectRepository(RefreshToken) private readonly tokens: Repository<RefreshToken>,
    private readonly tokensSvc: TokenService,
  ) {}

  async createSession(
    userId: string,
    meta: { userAgent?: string | null; ipAddress?: string | null; rememberMe?: boolean },
  ): Promise<IssuedRefreshToken> {
    const session = await this.sessions.save(
      this.sessions.create({
        id: randomUUID(),
        userId,
        userAgent: meta.userAgent?.slice(0, 255) ?? null,
        ipAddress: meta.ipAddress?.slice(0, 64) ?? null,
        rememberMe: meta.rememberMe ?? false,
        lastUsedAt: new Date(),
      }),
    );
    return this.issueToken(session, meta.rememberMe ?? false);
  }

  private async issueToken(session: UserSession, rememberMe: boolean): Promise<IssuedRefreshToken> {
    const created = this.tokensSvc.createRefreshToken();
    const expiresAt = this.tokensSvc.refreshExpiry(rememberMe);
    await this.tokens.save(
      this.tokens.create({
        id: created.id,
        sessionId: session.id,
        tokenHash: created.hash,
        expiresAt,
      }),
    );
    return { refreshToken: created.raw, sessionId: session.id, expiresAt };
  }

  async rotate(rawToken: string): Promise<{ session: UserSession; refreshToken: string }> {
    const hash = TokenService.hash(rawToken);
    const stored = await this.tokens.findOne({ where: { tokenHash: hash } });
    if (!stored) throw new UnauthorizedException({ code: "REFRESH_INVALID", message: "Invalid refresh token" });
    const session = await this.sessions.findOne({ where: { id: stored.sessionId } });
    if (!session || session.revokedAt) {
      throw new UnauthorizedException({ code: "SESSION_REVOKED", message: "Session revoked" });
    }
    if (stored.revokedAt || stored.usedAt) {
      await this.revokeSession(session.id);
      throw new UnauthorizedException({ code: "REFRESH_REUSED", message: "Refresh token reuse detected; session revoked" });
    }
    if (stored.expiresAt.getTime() < Date.now()) {
      throw new UnauthorizedException({ code: "REFRESH_EXPIRED", message: "Refresh token expired" });
    }
    const created = this.tokensSvc.createRefreshToken();
    await this.tokens.update({ id: stored.id }, { usedAt: new Date(), replacedByTokenId: created.id });
    await this.tokens.save(
      this.tokens.create({
        id: created.id,
        sessionId: session.id,
        tokenHash: created.hash,
        expiresAt: this.tokensSvc.refreshExpiry(session.rememberMe),
      }),
    );
    await this.sessions.update({ id: session.id }, { lastUsedAt: new Date() });
    return { session, refreshToken: created.raw };
  }

  async revokeSession(sessionId: string): Promise<void> {
    await this.sessions.update({ id: sessionId }, { revokedAt: new Date() });
    await this.tokens
      .createQueryBuilder()
      .update()
      .set({ revokedAt: () => "CURRENT_TIMESTAMP(3)" })
      .where("sessionId = :sessionId AND revokedAt IS NULL", { sessionId })
      .execute();
  }

  async revokeAllForUser(userId: string, exceptSessionId?: string): Promise<void> {
    const rows = await this.sessions.find({ where: { userId } });
    for (const row of rows) {
      if (exceptSessionId && row.id === exceptSessionId) continue;
      await this.revokeSession(row.id);
    }
  }

  async listSessions(userId: string) {
    const rows = await this.sessions.find({ where: { userId }, order: { createdAt: "DESC" }, take: 50 });
    return rows.map((row) => ({
      id: row.id,
      userAgent: row.userAgent,
      ipAddress: row.ipAddress,
      rememberMe: row.rememberMe,
      createdAt: row.createdAt,
      lastUsedAt: row.lastUsedAt,
      revoked: Boolean(row.revokedAt),
    }));
  }

  async isSessionActive(sessionId: string): Promise<boolean> {
    const session = await this.sessions.findOne({ where: { id: sessionId } });
    return Boolean(session && !session.revokedAt);
  }
}
