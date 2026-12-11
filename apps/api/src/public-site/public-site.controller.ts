import { Controller, Get, Header, Param, Req, Res } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Request, Response } from "express";
import { PublicRenderService } from "./public-render.service";
import { SiteResolverService } from "./site-resolver.service";

type PublicRequest = Request & { hostname: string; headers: Record<string, string | string[] | undefined> };

function requestHost(request: PublicRequest): string {
  const forwarded = request.headers["x-forwarded-host"];
  const host = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  return (host as string) ?? request.hostname ?? "";
}

/**
 * Public, unauthenticated site rendering.
 *
 * Tenant resolution is host-based (custom domain, then platform subdomain) with
 * a /s/<slug> path fallback for local development and shared domains. These
 * routes are read-only and never accept a tenant id from the body.
 */
@ApiTags("public")
@Controller()
export class PublicSiteController {
  constructor(
    private readonly resolver: SiteResolverService,
    private readonly renderer: PublicRenderService,
  ) {}

  @Get("s/:slug")
  @ApiOperation({ summary: "Public site by slug (local development fallback)" })
  async byPath(@Param("slug") slug: string, @Req() request: PublicRequest, @Res({ passthrough: true }) response: Response) {
    const resolved = await this.resolver.resolveBySlug(slug);
    if (!resolved) return response.status(404).send("Not found");
    const rendered = await this.renderer.renderPage(resolved.site, "/", requestHost(request));
    return this.send(response, rendered);
  }

  @Get("s/:slug/:path")
  @ApiOperation({ summary: "Public page by slug and path" })
  async pathBySlug(
    @Param("slug") slug: string,
    @Param("path") path: string,
    @Req() request: PublicRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const resolved = await this.resolver.resolveBySlug(slug);
    if (!resolved) return response.status(404).send("Not found");
    const rendered = await this.renderer.renderPage(resolved.site, "/" + path, requestHost(request));
    return this.send(response, rendered);
  }

  @Get()
  @Header("Cache-Control", "public, max-age=60, stale-while-revalidate=300")
  @ApiOperation({ summary: "Homepage for the host-resolved site" })
  async home(@Req() request: PublicRequest, @Res({ passthrough: true }) response: Response) {
    const resolved = await this.resolver.resolveByHost(requestHost(request));
    if (!resolved) return response.status(404).send("No site is configured for this host");
    const rendered = await this.renderer.renderPage(resolved.site, "/", requestHost(request));
    return this.send(response, rendered);
  }

  @Get("*path")
  @Header("Cache-Control", "public, max-age=60, stale-while-revalidate=300")
  @ApiOperation({ summary: "Any published page for the host-resolved site" })
  async page(@Req() request: PublicRequest, @Res({ passthrough: true }) response: Response) {
    const url = new URL(request.originalUrl ?? request.url, "http://localhost");
    const path = url.pathname;
    if (path.startsWith("/api") || path === "/robots.txt" || path === "/sitemap.xml") {
      return response.status(404).send("Not found");
    }
    const resolved = await this.resolver.resolveByHost(requestHost(request));
    if (!resolved) return response.status(404).send("No site is configured for this host");
    const rendered = await this.renderer.renderPage(resolved.site, path, requestHost(request));
    return this.send(response, rendered);
  }

  @Get("robots.txt")
  @ApiOperation({ summary: "robots.txt for the host-resolved site" })
  async robots(@Req() request: PublicRequest, @Res({ passthrough: true }) response: Response) {
    const resolved = await this.resolver.resolveByHost(requestHost(request));
    if (!resolved) return response.status(404).type("text/plain").send("No site is configured for this host");
    const body = await this.renderer.robotsTxt(resolved.site, requestHost(request));
    return response.status(200).type("text/plain; charset=utf-8").send(body);
  }

  @Get("sitemap.xml")
  @ApiOperation({ summary: "XML sitemap for the host-resolved site (published, indexable routes only)" })
  async sitemap(@Req() request: PublicRequest, @Res({ passthrough: true }) response: Response) {
    const resolved = await this.resolver.resolveByHost(requestHost(request));
    if (!resolved) return response.status(404).type("text/plain").send("No site is configured for this host");
    const body = await this.renderer.sitemapTxt(resolved.site, requestHost(request));
    return response.status(200).type("application/xml; charset=utf-8").send(body);
  }

  @Get("s/:slug/sitemap.xml")
  @ApiOperation({ summary: "XML sitemap for a slug-resolved site (local development)" })
  async sitemapBySlug(
    @Param("slug") slug: string,
    @Req() request: PublicRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const resolved = await this.resolver.resolveBySlug(slug);
    if (!resolved) return response.status(404).type("text/plain").send("Not found");
    const body = await this.renderer.sitemapTxt(resolved.site, requestHost(request));
    return response.status(200).type("application/xml; charset=utf-8").send(body);
  }

  @Get("preview/:token")
  @Header("X-Robots-Tag", "noindex, nofollow")
  @ApiOperation({ summary: "Draft preview by signed link (never cached)" })
  async preview(@Param("token") token: string, @Req() request: PublicRequest, @Res({ passthrough: true }) response: Response) {
    response.setHeader("Cache-Control", "no-store");
    const rendered = await this.renderer.renderPreview(token, "/");
    return this.send(response, rendered);
  }

  @Get("preview/:token/:path")
  @Header("X-Robots-Tag", "noindex, nofollow")
  @ApiOperation({ summary: "Draft preview of a specific page" })
  async previewPath(
    @Param("token") token: string,
    @Param("path") path: string,
    @Req() request: PublicRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    response.setHeader("Cache-Control", "no-store");
    const rendered = await this.renderer.renderPreview(token, "/" + path);
    return this.send(response, rendered);
  }

  @Get("c/:collectionSlug")
  @Header("Cache-Control", "public, max-age=60, stale-while-revalidate=300")
  @ApiOperation({ summary: "Collection listing for the host-resolved site (dynamic route)" })
  async collection(@Param("collectionSlug") collectionSlug: string, @Req() request: PublicRequest, @Res({ passthrough: true }) response: Response) {
    const resolved = await this.resolver.resolveByHost(requestHost(request));
    if (!resolved) return response.status(404).send("No site is configured for this host");
    const rendered = await this.renderer.renderCollectionPage(resolved.site, collectionSlug, undefined, requestHost(request));
    return this.send(response, rendered);
  }

  @Get("c/:collectionSlug/:entrySlug")
  @Header("Cache-Control", "public, max-age=60, stale-while-revalidate=300")
  @ApiOperation({ summary: "Collection entry detail for the host-resolved site (dynamic route)" })
  async collectionEntry(
    @Param("collectionSlug") collectionSlug: string,
    @Param("entrySlug") entrySlug: string,
    @Req() request: PublicRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const resolved = await this.resolver.resolveByHost(requestHost(request));
    if (!resolved) return response.status(404).send("No site is configured for this host");
    const rendered = await this.renderer.renderCollectionPage(resolved.site, collectionSlug, entrySlug, requestHost(request));
    return this.send(response, rendered);
  }

  @Get("s/:slug/c/:collectionSlug")
  @ApiOperation({ summary: "Collection listing by site slug (local development)" })
  async collectionBySlug(
    @Param("slug") slug: string,
    @Param("collectionSlug") collectionSlug: string,
    @Req() request: PublicRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const resolved = await this.resolver.resolveBySlug(slug);
    if (!resolved) return response.status(404).send("Not found");
    const rendered = await this.renderer.renderCollectionPage(resolved.site, collectionSlug, undefined, requestHost(request));
    return this.send(response, rendered);
  }

  @Get("s/:slug/c/:collectionSlug/:entrySlug")
  @ApiOperation({ summary: "Collection entry detail by site slug (local development)" })
  async collectionEntryBySlug(
    @Param("slug") slug: string,
    @Param("collectionSlug") collectionSlug: string,
    @Param("entrySlug") entrySlug: string,
    @Req() request: PublicRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const resolved = await this.resolver.resolveBySlug(slug);
    if (!resolved) return response.status(404).send("Not found");
    const rendered = await this.renderer.renderCollectionPage(resolved.site, collectionSlug, entrySlug, requestHost(request));
    return this.send(response, rendered);
  }

  private send(response: Response, rendered: { status: number; contentType: string; body: string; etag?: string; location?: string }) {
    if (rendered.location) {
      // Permanent redirect recorded by the CMS (e.g. after a slug change).
      return response.redirect(rendered.status, rendered.location);
    }
    if (rendered.etag) response.setHeader("ETag", rendered.etag);
    return response.status(rendered.status).type(rendered.contentType).send(rendered.body);
  }
}
