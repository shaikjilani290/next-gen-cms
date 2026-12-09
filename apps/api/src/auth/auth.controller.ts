import { Body, Controller, Get, HttpCode, Post, Req, Res, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import type { Request, Response } from "express";
import { AuthService, AuthContext } from "./auth.service";
import { JwtAuthGuard } from "./auth.guard";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import type { AuthenticatedUser } from "./types";
import {
  ChangePasswordDto,
  ForgotPasswordDto,
  LoginDto,
  RefreshDto,
  RegisterDto,
  ResetPasswordDto,
  UpdateProfileDto,
  VerifyEmailDto,
} from "./dto/auth.dto";
import { SessionService } from "./session.service";
import { ServerEnvService } from "../common/server-env.service";

export const REFRESH_COOKIE = "yrcms_rt";

@ApiTags("auth")
@Controller("auth")
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
    private readonly serverEnv: ServerEnvService,
  ) {}

  private context(req: Request): AuthContext {
    return { ip: req.ip ?? null, userAgent: req.headers["user-agent"] ?? null };
  }

  private setRefreshCookie(res: Response, token: string, rememberMe: boolean) {
    res.cookie(REFRESH_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: this.serverEnv.isProduction,
      path: "/api/v1/auth",
      maxAge: (rememberMe ? 30 : 14) * 24 * 60 * 60 * 1000,
    });
  }

  @Post("register")
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: "Create an account (onboarding step 1)" })
  async register(@Body() dto: RegisterDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const result = await this.auth.register(dto, this.context(req));
    this.setRefreshCookie(res, result.refreshToken, false);
    return result;
  }

  @Post("login")
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: "Log in with email and password" })
  async login(@Body() dto: LoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const result = await this.auth.login(dto.email, dto.password, dto.rememberMe ?? false, this.context(req));
    this.setRefreshCookie(res, result.refreshToken, dto.rememberMe ?? false);
    return result;
  }

  @Post("refresh")
  @HttpCode(200)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  async refresh(
    @Body() dto: RefreshDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const cookieToken = (req as Request & { cookies?: Record<string, string> }).cookies?.[REFRESH_COOKIE];
    const result = await this.auth.refresh(dto, cookieToken);
    this.setRefreshCookie(res, result.refreshToken, true);
    return result;
  }

  @Post("logout")
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  async logout(@CurrentUser() user: AuthenticatedUser, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(user.sessionId);
    res.clearCookie(REFRESH_COOKIE, { path: "/api/v1/auth" });
    return { ok: true };
  }

  @Post("logout-all")
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  async logoutAll(@CurrentUser() user: AuthenticatedUser) {
    await this.auth.logoutEverywhere(user.userId, user.sessionId);
    return { ok: true };
  }

  @Get("me")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  async me(@CurrentUser() user: AuthenticatedUser) {
    return this.auth.me(user.userId, user.organizationId);
  }

  @Post("switch-organization")
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  async switchOrganization(@CurrentUser() user: AuthenticatedUser, @Body("organizationId") organizationId: string) {
    return this.auth.switchOrganization(user.userId, user.sessionId, organizationId);
  }

  @Get("sessions")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  async sessions_(@CurrentUser() user: AuthenticatedUser) {
    const rows = await this.sessions.listSessions(user.userId);
    return rows.map((row) => ({ ...row, current: row.id === user.sessionId }));
  }

  @Post("sessions/:id/revoke")
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  async revokeSession(@CurrentUser() user: AuthenticatedUser, @Body("id") id: string) {
    const rows = await this.sessions.listSessions(user.userId);
    if (rows.some((row) => row.id === id)) await this.sessions.revokeSession(id);
    return { ok: true };
  }

  @Post("password/change")
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  async changePassword(@CurrentUser() user: AuthenticatedUser, @Body() dto: ChangePasswordDto) {
    return this.auth.changePassword(user.userId, user.sessionId, dto.currentPassword, dto.newPassword);
  }

  @Post("password/forgot")
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.auth.forgotPassword(dto.email);
  }

  @Post("password/reset")
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async resetPassword(@Body() dto: ResetPasswordDto) {
    return this.auth.resetPassword(dto.token, dto.password);
  }

  @Post("email/verify")
  @HttpCode(200)
  async verifyEmail(@Body() dto: VerifyEmailDto) {
    return this.auth.verifyEmail(dto.token);
  }

  @Post("email/resend")
  @HttpCode(200)
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  async resendVerification(@CurrentUser() user: AuthenticatedUser) {
    return this.auth.resendVerification(user.userId);
  }

  @Post("profile")
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  async updateProfile(@CurrentUser() user: AuthenticatedUser, @Body() dto: UpdateProfileDto) {
    return this.auth.updateProfile(user.userId, dto);
  }
}
