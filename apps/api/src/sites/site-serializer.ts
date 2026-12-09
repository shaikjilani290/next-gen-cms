import type { Site } from "../entities";

/** Public shape of a website returned by the API. */
export function serializeSite(site: Site) {
  return {
    id: site.id,
    organizationId: site.organizationId,
    name: site.name,
    slug: site.slug,
    category: site.category,
    description: site.description,
    status: site.status,
    published: site.published,
    visibility: site.visibility,
    theme: site.theme,
    favicon: site.favicon,
    branding: site.branding,
    firstPublishedAt: site.firstPublishedAt,
    lastPublishedAt: site.lastPublishedAt,
    createdAt: site.createdAt,
    updatedAt: site.updatedAt,
  };
}
