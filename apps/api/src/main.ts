import "./load-env";
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { Logger, ValidationPipe, VersioningType } from "@nestjs/common";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import helmet from "helmet";
import compression from "compression";
import cookieParser from "cookie-parser";
import { serverEnv, isProduction, getBranding, validateServerEnv } from "@yourcms/config";
import { AppModule } from "./app.module";
import { AllExceptionsFilter } from "./common/filters/all-exceptions.filter";
import { RequestIdInterceptor } from "./common/interceptors/request-id.interceptor";
import { mountPublicRoutes } from "./public-site/public-routes";

export async function createApp() {
  const config = serverEnv();
  const app = await NestFactory.create(AppModule, { bufferLogs: false });

  app.setGlobalPrefix("api");
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: "1" });
  app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
  app.use(compression());
  app.use(cookieParser(config.auth.cookieSecret));
  app.enableCors({
    origin: config.api.corsOrigins.length > 0 ? config.api.corsOrigins : false,
    credentials: true,
    methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
  });
  app.useGlobalFilters(app.get(AllExceptionsFilter));
  app.useGlobalInterceptors(app.get(RequestIdInterceptor));
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
      stopAtFirstError: false,
    }),
  );
  app.enableShutdownHooks();

  const swagger = new DocumentBuilder()
    .setTitle(`${getBranding().name} API`)
    .setDescription("Multi-tenant visual CMS and website builder API. JSON content in, semantic HTML out.")
    .setVersion("1.0.0")
    .addBearerAuth()
    .addCookieAuth("yrcms_rt", { type: "apiKey", in: "cookie" })
    .build();
  SwaggerModule.setup("api/docs", app, SwaggerModule.createDocument(app, swagger), {
    swaggerOptions: { persistAuthorization: true },
  });

  // Root-level public routes (/s/:slug, /preview/:token, /media/*, robots,
  // host-resolved pages) live outside the /api/v1 prefix.
  mountPublicRoutes(app);

  return app;
}

async function bootstrap() {
  const logger = new Logger("Bootstrap");
  const configProblems = validateServerEnv(serverEnv());
  if (configProblems.length > 0) {
    // Wrong public URLs break emails, preview links and media URLs, so this is fatal.
    for (const problem of configProblems) logger.error(problem);
    throw new Error("Invalid production environment configuration");
  }
  const app = await createApp();
  const port = serverEnv().api.port;
  // Bind loopback by default so the port is reachable on both 127.0.0.1 and ::1;
  // set API_HOST=0.0.0.0 (or ::) to expose the API on the network.
  const host = process.env.API_HOST ?? "127.0.0.1";
  await app.listen(port, host);
  logger.log(`API ready on http://localhost:${port} (host ${host}, ${isProduction() ? "production" : "development"})`);
}

if (require.main === module) {
  bootstrap().catch((error) => {
    // eslint-disable-next-line no-console
    console.error("Fatal startup error", error);
    process.exit(1);
  });
}
