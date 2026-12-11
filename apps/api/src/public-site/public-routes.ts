import type { INestApplication } from "@nestjs/common";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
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

interface TrustedAsset {
  body: Buffer;
  etag: string;
  contentType: string;
}

/**
 * Loads a platform-owned trusted static asset into memory once at startup.
 * Only the animation runtime and the GSAP vendor bundles are served this way;
 * published pages never embed scripts of their own (product rule: no user
 * JavaScript). Files are hashed for stable ETags so browsers/CDNs can cache
 * them and a deploy invalidates caches automatically.
 */
function loadTrustedAsset(moduleId: string): TrustedAsset | null {
  try {
    const resolved = require.resolve(moduleId);
    const body = readFileSync(resolved);
    return {
      body,
      etag: '"' + createHash("sha1").update(body).digest("hex").slice(0, 20) + '"',
      contentType: "application/javascript; charset=utf-8",
    };
  } catch {
    return null;
  }
}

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
  const collection = handle((request, response) =>
    publicController().collection(request.params.collectionSlug as string, request, response),
  );
  const collectionEntry = handle((request, response) =>
    publicController().collectionEntry(
      request.params.collectionSlug as string,
      request.params.entrySlug as string,
      request,
      response,
    ),
  );
  const collectionBySite = handle((request, response) =>
    publicController().collectionBySlug(request.params.slug as string, request.params.collectionSlug as string, request, response),
  );
  const collectionEntryBySite = handle((request, response) =>
    publicController().collectionEntryBySlug(
      request.params.slug as string,
      request.params.collectionSlug as string,
      request.params.entrySlug as string,
      request,
      response,
    ),
  );
  const robots = handle((request, response) => publicController().robots(request, response));
  const home = handle((request, response) => publicController().home(request, response));
  const sitemap = handle((request, response) => publicController().sitemap(request, response));
  const sitemapBySlug = handle((request, response) =>
    publicController().sitemapBySlug(request.params.slug as string, request, response),
  );

  // Platform-owned trusted JS assets (animation runtime + GSAP vendors),
  // served same-origin so published pages and preview pages can defer-load
  // them. Registered before the host-resolved fallback below.
  const trustedAssets: [string, TrustedAsset | null][] = [
    ["/animation-runtime.js", loadTrustedAsset("@yourcms/animation-engine/runtime/animation-runtime.js")],
    ["/form-runtime.js", loadTrustedAsset("@yourcms/renderer/runtime/form-runtime.js")],
    ["/vendor/gsap.min.js", loadTrustedAsset("gsap/dist/gsap.min.js")],
    ["/vendor/ScrollTrigger.min.js", loadTrustedAsset("gsap/dist/ScrollTrigger.min.js")],
  ];
  for (const [path, asset] of trustedAssets) {
    if (!asset) continue;
    expressApp.get(path, (request: Request, response: Response) => {
      if (request.headers["if-none-match"] === asset.etag) {
        response.status(304).end();
        return;
      }
      response.setHeader("ETag", asset.etag);
      response.setHeader("Cache-Control", "public, max-age=86400, stale-while-revalidate=604800");
      response.type(asset.contentType).send(asset.body);
    });
  }

  expressApp.get("/media/*key", serveMedia);
  // Specific routes first: /s/:slug/sitemap.xml must not fall into the
  // wildcard page route below.
  expressApp.get("/sitemap.xml", sitemap);
  expressApp.get("/s/:slug/sitemap.xml", sitemapBySlug);
  // Dynamic collection routes (ADR-022). Registered before the /s/:slug
  // wildcard so /s/:siteSlug/c/... is not swallowed by the page catch-all.
  expressApp.get("/c/:collectionSlug", collection);
  expressApp.get("/c/:collectionSlug/:entrySlug", collectionEntry);
  expressApp.get("/s/:slug/c/:collectionSlug", collectionBySite);
  expressApp.get("/s/:slug/c/:collectionSlug/:entrySlug", collectionEntryBySite);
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