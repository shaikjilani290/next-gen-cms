import { Controller, Get, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { blockRegistry } from "@yourcms/block-registry";
import { JwtAuthGuard } from "../auth/auth.guard";

/**
 * Exposes the canonical block registry as plain JSON for the builder UI.
 * The palette payload carries no zod objects, so the dashboard never has to
 * bundle the registry (or a second block system) of its own.
 */
@ApiTags("blocks")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller("blocks")
export class BlocksController {
  @Get("palette")
  @ApiOperation({ summary: "Block palette: metadata, prop controls and defaults for every registered block" })
  palette() {
    return {
      items: blockRegistry.all().map((block) => ({
        type: block.type,
        version: block.version,
        label: block.label,
        description: block.description,
        category: block.category,
        icon: block.icon,
        tags: block.tags,
        container: block.container,
        allowedChildren: block.allowedChildren ?? null,
        props: block.props,
        defaults: block.defaults,
        requiresPlugins: block.requiresPlugins ?? [],
        singleton: block.singleton ?? false,
        source: block.source,
      })),
    };
  }
}