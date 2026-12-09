import { Global, Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { TypeOrmModule } from "@nestjs/typeorm";
import {
  EmailVerification,
  Organization,
  OrganizationMember,
  PasswordResetToken,
  RefreshToken,
  User,
  UserSession,
} from "../entities";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { JwtAuthGuard, OptionalAuthGuard } from "./auth.guard";
import { PasswordService } from "./password.service";
import { PermissionsGuard } from "./permissions.guard";
import { RbacService } from "./rbac.service";
import { SessionService } from "./session.service";
import { TokenService } from "./token.service";

@Global()
@Module({
  imports: [
    JwtModule.register({}),
    TypeOrmModule.forFeature([
      User,
      UserSession,
      RefreshToken,
      PasswordResetToken,
      EmailVerification,
      Organization,
      OrganizationMember,
    ]),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    SessionService,
    TokenService,
    PasswordService,
    RbacService,
    JwtAuthGuard,
    OptionalAuthGuard,
    PermissionsGuard,
  ],
  exports: [
    AuthService,
    SessionService,
    TokenService,
    PasswordService,
    RbacService,
    JwtAuthGuard,
    OptionalAuthGuard,
    PermissionsGuard,
    JwtModule,
    TypeOrmModule,
  ],
})
export class AuthModule {}

export { RbacService as Rbac };
