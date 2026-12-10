import type { INestApplication } from "@nestjs/common";
import { extname } from "node:path";
import type { Express, NextFunction, Request, RequestHandler, Response } from "express";
import { StorageService } from "../storage/storage.service";
import { PublicRenderService } from "./public-render.service";
import { PublicSiteController } from "./public-site.controller";
import { SiteResolverService } from "./site-resolver.service";

const CONTENT_TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".pdf": "application/pdf",
  ".txt": "text/plain; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
  ".zip": "application/zip",
};

/**
 * Mounts the root-level public routes (outside the /api/v1 prefix):
 *
 *   GET /media/<key>            stored objects (public media URLs)
 *   GET /s/:slug[/...]          site by path slug (local development)
 *   GET /preview/:token[/...]   signed draft previews
 *   GET /robots.txt             host-resolved robots
 *   GET /                       host-resolved homepage
 *   GET /*                      host-resolved published pages (custom domains)
 *
 * The layers are registered before Nest's own routes, so every handler first
 * checks that the request is not an /api request and calls next() otherwise.
 * Services are resolved lazily on the first request because the DI container
 * (TypeORM repositories) is only ready after the application initializes.
 */
export function mountPublicRoutes(app: INestApplication) {
  const expressApp = app.getHttpAdapter().getInstance() as Express;

  // Services are resolved lazily per request because the DI container
  // (TypeORM repositories) is only ready after the application initializes.
  // app.get() returns the registered singleton, so this is a cheap lookup.
  const publicController = (): PublicSiteController =>
    new PublicSiteController(app.get(SiteResolverService), app.get(PublicRenderService));
  const storageService = (): StorageService => app.get(StorageService);

  const handle =
    (run: (request: Request, response: Response) => Promise<unknown> | void): RequestHandler =>
    (request, response, next) => {
      if (request.method !== "GET" || request.path.startsWith("/api")) return next();
      Promise.resolve(run(request, response)).catch(next);
    };

  const serveMedia = handle(async (request, response) => {
    const raw = request.params.key;
    const key = Array.isArray(raw) ? raw.join("/") : String(raw ?? "");
    const body = await storageService().current.get(key);
    response.setHeader("content-type", CONTENT_TYPES[extname(key).toLowerCase()] ?? "application/octet-stream");
    response.setHeader("cache-control", "public, max-age=86400, stale-while-revalidate=604800");
    response.send(body);
  });

  const bySlug = handle((request, response) =>
    publicController().byPath(request.params.slug as string, request, response),
  );
  const bySlugPath = handle((request, response) => {
    const raw = request.params.path;
    const path = Array.isArray(raw) ? raw.join("/") : String(raw ?? "");
    return publicController().pathBySlug(request.params.slug as string, path, request, response);
  });
  const preview = handle((request, response) =>
    publicController().preview(request.params.token as string, request, response),
  );
  const previewPath = handle((request, response) => {
    const raw = request.params.path;
    const path = Array.isArray(raw) ? raw.join("/") : String(raw ?? "");
    return publicController().previewPath(request.params.token as string, path, request, response);
  });
  const robots = handle((request, response) => publicController().robots(request, response));
  const home = handle((request, response) => publicController().home(request, response));
  const sitemap = handle((request, response) => publicController().sitemap(request, response));
  const sitemapBySlug = handle((request, response) =>
    publicController().sitemapBySlug(request.params.slug as string, request, response),
  );

  expressApp.get("/media/*key", serveMedia);
  // Specific routes first: /s/:slug/sitemap.xml must not fall into the
  // wildcard page route below.
  expressApp.get("/sitemap.xml", sitemap);
  expressApp.get("/s/:slug/sitemap.xml", sitemapBySlug);
  expressApp.get("/s/:slug", bySlug);
  expressApp.get("/s/:slug/*path", bySlugPath);
  expressApp.get("/preview/:token", preview);
  expressApp.get("/preview/:token/*path", previewPath);
  expressApp.get("/robots.txt", robots);
  expressApp.get("/", home);

  // Host-resolved fallback for custom domains: any other GET that no API or
  // public route above matched is rendered as a published page for the host.
  expressApp.use((request: Request, response: Response, next: NextFunction) => {
    if (request.method !== "GET" || request.path.startsWith("/api")) return next();
    publicController()
      .page(request, response)
      .catch(next);
  });
}