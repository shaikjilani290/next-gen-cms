import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { DataSource, IsNull, MoreThan, Repository } from "typeorm";
import { randomUUID } from "node:crypto";
import { Organization, OrganizationMember, PasswordResetToken, EmailVerification, User } from "../entities";
import { PasswordService } from "./password.service";
import { SessionService } from "./session.service";
import { TokenService } from "./token.service";
import { MailService } from "../mail/mail.service";
import { AuditService } from "../platform/audit.service";
import { RefreshDto } from "./dto/auth.dto";

const MAX_FAILED_LOGINS = 10;
const LOCK_MINUTES = 15;

export interface AuthContext {
  ip?: string | null;
  userAgent?: string | null;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger("Auth");

  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Organization) private readonly orgs: Repository<Organization>,
    @InjectRepository(OrganizationMember) private readonly members: Repository<OrganizationMember>,
    @InjectRepository(PasswordResetToken) private readonly resets: Repository<PasswordResetToken>,
    @InjectRepository(EmailVerification) private readonly verifications: Repository<EmailVerification>,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly tokens: TokenService,
    private readonly mail: MailService,
    private readonly audit: AuditService,
    private readonly dataSource: DataSource,
  ) {}

  async register(input: { email: string; name: string; password: string; referralCode?: string }, ctx: AuthContext) {
    const email = input.email.trim().toLowerCase();
    try {
      this.passwords.assertStrong(input.password);
    } catch (error) {
      throw new BadRequestException({ code: "WEAK_PASSWORD", message: (error as Error).message });
    }
    const existing = await this.users.findOne({ where: { email }, withDeleted: true });
    if (existing) {
      throw new ConflictException({ code: "EMAIL_TAKEN", message: "An account with this email already exists" });
    }
    const user = this.users.create({
      id: randomUUID(),
      email,
      name: input.name.trim(),
      passwordHash: await this.passwords.hash(input.password),
      emailVerified: false,
      status: "active",
    });
    await this.users.save(user);
    await this.sendVerification(user);
    const result = await this.issueTokens(user, ctx, false);
    await this.audit.record({ action: "auth.register", actorUserId: user.id, ipAddress: ctx.ip ?? null });
    return { user: this.publicUser(user), ...result };
  }

  async login(email: string, password: string, rememberMe: boolean, ctx: AuthContext) {
    const normalized = email.trim().toLowerCase();
    const user = await this.users
      .createQueryBuilder("user")
      .addSelect("user.passwordHash")
      .where("user.email = :email", { email: normalized })
      .andWhere("user.deletedAt IS NULL")
      .getOne();
    const genericError = new UnauthorizedException({
      code: "INVALID_CREDENTIALS",
      message: "Invalid email or password",
    });
    if (!user) {
      // Constant-time-ish: hash anyway so timing does not reveal account existence.
      await this.passwords.verify(password, "$2b$12$abcdefghijklmnopqrstuv");
      throw genericError;
    }
    if (user.status !== "active") {
      throw new ForbiddenException({ code: "ACCOUNT_SUSPENDED", message: "This account is not active" });
    }
    const ok = await this.passwords.verify(password, user.passwordHash);
    if (!ok) {
      user.failedLoginCount += 1;
      await this.users.save(user);
      await this.audit.record({ action: "auth.login_failed", actorUserId: user.id, ipAddress: ctx.ip ?? null });
      if (user.failedLoginCount >= MAX_FAILED_LOGINS) {
        throw new ForbiddenException({
          code: "ACCOUNT_LOCKED",
          message: `Too many failed attempts. Try again in ${LOCK_MINUTES} minutes.`,
        });
      }
      throw genericError;
    }
    user.failedLoginCount = 0;
    user.lastLoginAt = new Date();
    await this.users.save(user);
    const result = await this.issueTokens(user, ctx, rememberMe);
    await this.audit.record({ action: "auth.login", actorUserId: user.id, ipAddress: ctx.ip ?? null });
    return { user: this.publicUser(user), ...result };
  }

  async refresh(dto: RefreshDto, cookieToken: string | undefined) {
    const raw = dto.refreshToken ?? cookieToken;
    if (!raw) throw new UnauthorizedException({ code: "REFRESH_MISSING", message: "No refresh token supplied" });
    const { session, refreshToken } = await this.sessions.rotate(raw);
    const user = await this.users.findOne({ where: { id: session.userId } });
    if (!user || user.status !== "active") {
      throw new UnauthorizedException({ code: "ACCOUNT_INACTIVE", message: "Account is not active" });
    }
    const access = await this.buildAccess(user, session.id);
    return { user: this.publicUser(user), ...access, refreshToken };
  }

  async logout(sessionId: string) {
    await this.sessions.revokeSession(sessionId);
  }

  async logoutEverywhere(userId: string, sessionId: string) {
    await this.sessions.revokeAllForUser(userId, sessionId);
  }

  async me(userId: string, activeOrgId: string | null) {
    const user = await this.users.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException({ code: "USER_NOT_FOUND", message: "User not found" });
    const memberships = await this.members.find({ where: { userId, status: "active" } });
    const orgs = memberships.length
      ? await this.orgs.findByIds(memberships.map((m) => m.organizationId))
      : [];
    return {
      ...this.publicUser(user),
      organizations: memberships.map((membership) => {
        const org = orgs.find((candidate) => candidate.id === membership.organizationId);
        return {
          id: membership.organizationId,
          name: org?.name ?? "",
          slug: org?.slug ?? "",
          role: membership.roleSlug,
          status: membership.status,
          isActive: membership.organizationId === activeOrgId,
        };
      }),
    };
  }

  /** Switch the active organization carried by freshly issued access tokens. */
  async switchOrganization(userId: string, sessionId: string, organizationId: string) {
    const membership = await this.members.findOne({ where: { userId, organizationId, status: "active" } });
    if (!membership) {
      throw new ForbiddenException({ code: "NOT_A_MEMBER", message: "You are not a member of this organization" });
    }
    const user = await this.users.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException({ code: "USER_NOT_FOUND", message: "User not found" });
    const access = this.buildAccessFor(user, sessionId, organizationId, membership.roleSlug);
    return { ...access, organizationId, role: membership.roleSlug };
  }

  async changePassword(userId: string, sessionId: string, currentPassword: string, newPassword: string) {
    const user = await this.users
      .createQueryBuilder("user")
      .addSelect("user.passwordHash")
      .where("user.id = :userId", { userId })
      .getOne();
    if (!user) throw new NotFoundException({ code: "USER_NOT_FOUND", message: "User not found" });
    if (!(await this.passwords.verify(currentPassword, user.passwordHash))) {
      throw new BadRequestException({ code: "PASSWORD_INCORRECT", message: "Current password is incorrect" });
    }
    try {
      this.passwords.assertStrong(newPassword);
    } catch (error) {
      throw new BadRequestException({ code: "WEAK_PASSWORD", message: (error as Error).message });
    }
    user.passwordHash = await this.passwords.hash(newPassword);
    await this.users.save(user);
    await this.sessions.revokeAllForUser(userId, sessionId);
    await this.audit.record({ action: "auth.password_changed", actorUserId: userId });
    return { ok: true };
  }

  async forgotPassword(email: string) {
    const user = await this.users.findOne({ where: { email: email.trim().toLowerCase() } });
    // Always answer the same way to avoid account enumeration.
    if (user) {
      const token = this.tokens.createOpaqueToken();
      await this.resets.save(
        this.resets.create({
          id: randomUUID(),
          userId: user.id,
          tokenHash: token.hash,
          expiresAt: new Date(Date.now() + 60 * 60 * 1000),
        }),
      );
      await this.mail.sendPasswordReset(user.email, token.raw);
    }
    return { ok: true };
  }

  async resetPassword(token: string, password: string) {
    const hash = TokenService.hash(token);
    const record = await this.resets.findOne({
      where: { tokenHash: hash, usedAt: IsNull(), expiresAt: MoreThan(new Date()) },
    });
    if (!record) throw new BadRequestException({ code: "RESET_INVALID", message: "This reset link is invalid or expired" });
    try {
      this.passwords.assertStrong(password);
    } catch (error) {
      throw new BadRequestException({ code: "WEAK_PASSWORD", message: (error as Error).message });
    }
    await this.dataSource.transaction(async (manager) => {
      await manager.update(PasswordResetToken, { id: record.id }, { usedAt: new Date() });
      await manager.update(User, { id: record.userId }, { passwordHash: await this.passwords.hash(password) });
    });
    await this.sessions.revokeAllForUser(record.userId);
    await this.audit.record({ action: "auth.password_reset", actorUserId: record.userId });
    return { ok: true };
  }

  async verifyEmail(token: string) {
    const record = await this.verifications.findOne({ where: { tokenHash: TokenService.hash(token) } });
    if (!record || record.verifiedAt || record.expiresAt.getTime() < Date.now()) {
      throw new BadRequestException({ code: "VERIFY_INVALID", message: "This verification link is invalid or expired" });
    }
    record.verifiedAt = new Date();
    await this.verifications.save(record);
    await this.users.update({ id: record.userId }, { emailVerified: true });
    return { ok: true };
  }

  async resendVerification(userId: string) {
    const user = await this.users.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException({ code: "USER_NOT_FOUND", message: "User not found" });
    if (user.emailVerified) return { ok: true, alreadyVerified: true };
    await this.sendVerification(user);
    return { ok: true, alreadyVerified: false };
  }

  async updateProfile(userId: string, input: { name?: string; locale?: string; preferences?: Record<string, unknown> }) {
    const user = await this.users.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException({ code: "USER_NOT_FOUND", message: "User not found" });
    if (input.name) user.name = input.name;
    if (input.locale !== undefined) user.locale = input.locale;
    if (input.preferences) user.preferences = input.preferences;
    await this.users.save(user);
    return this.publicUser(user);
  }

  private async sendVerification(user: User) {
    const token = this.tokens.createOpaqueToken();
    await this.verifications.save(
      this.verifications.create({
        id: randomUUID(),
        userId: user.id,
        tokenHash: token.hash,
        expiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000),
      }),
    );
    await this.mail.sendEmailVerification(user.email, token.raw);
  }

  private async issueTokens(user: User, ctx: AuthContext, rememberMe: boolean) {
    const session = await this.sessions.createSession(user.id, {
      userAgent: ctx.userAgent ?? null,
      ipAddress: ctx.ip ?? null,
      rememberMe,
    });
    const access = await this.buildAccess(user, session.sessionId);
    return { ...access, refreshToken: session.refreshToken };
  }

  private async buildAccess(user: User, sessionId: string) {
    const membership = await this.members.findOne({ where: { userId: user.id, status: "active" } });
    return this.buildAccessFor(user, sessionId, membership?.organizationId ?? null, membership?.roleSlug ?? null);
  }

  private buildAccessFor(user: User, sessionId: string, organizationId: string | null, role: string | null) {
    const accessToken = this.tokens.signAccessToken({
      sub: user.id,
      sid: sessionId,
      email: user.email,
      adm: user.isPlatformAdmin,
      org: organizationId,
      role,
    });
    return { accessToken, accessExpiresIn: this.tokens.accessTtlSeconds, sessionId, organizationId, role };
  }

  private publicUser(user: User) {
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      emailVerified: user.emailVerified,
      isPlatformAdmin: user.isPlatformAdmin,
      locale: user.locale,
      preferences: user.preferences,
      createdAt: user.createdAt,
    };
  }
}
