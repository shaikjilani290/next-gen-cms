import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { TypeOrmModule } from "@nestjs/typeorm";
import { ThrottlerModule, ThrottlerGuard } from "@nestjs/throttler";
import { APP_GUARD } from "@nestjs/core";
import { ScheduleModule } from "@nestjs/schedule";
import { serverEnv } from "@yourcms/config";
import { ormOptions } from "./database/typeorm.config";
import { CommonModule } from "./common/common.module";
import { AuthModule } from "./auth/auth.module";
import { BlocksModule } from "./blocks/blocks.module";
import { DocumentsModule } from "./documents/documents.module";
import { ComponentsModule } from "./components/components.module";
import { SectionsModule } from "./sections/sections.module";
import { FormsModule } from "./forms/forms.module";
import { CollectionsModule } from "./collections/collections.module";
import { MailModule } from "./mail/mail.module";
import { PlatformModule } from "./platform/platform.module";
import { StorageModule } from "./storage/storage.module";
import { MediaModule } from "./media/media.module";
import { ThemesModule } from "./themes/themes.module";
import { PublicSiteModule } from "./public-site/public-site.module";
import { TenantsModule } from "./tenants/tenants.module";
import { HealthModule } from "./health/health.module";
import { SitesModule } from "./sites/sites.module";
import { PagesModule } from "./pages/pages.module";

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, cache: true }),
    ThrottlerModule.forRoot({ throttlers: [{ ttl: 60_000, limit: 1000 }] }),
    ScheduleModule.forRoot(),
    TypeOrmModule.forRoot(ormOptions()),
    CommonModule,
    BlocksModule,
    DocumentsModule,
    ComponentsModule,
    SectionsModule,
    FormsModule,
    CollectionsModule,
    MailModule,
    AuthModule,
    TenantsModule,
    PlatformModule,
    StorageModule,
    MediaModule,
    ThemesModule,
    PublicSiteModule,
    HealthModule,
    SitesModule,
    PagesModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}

