import { Controller, Get, Param, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { JwtAuthGuard } from "../auth/auth.guard";
import { SectionCatalog } from "./section-catalog";

/**
 * Platform section catalog — pre-designed block trees any authenticated user
 * can browse and insert (as independent copies) from the builder. Mirrors the
 * theme gallery's access model: JWT only, no site context required.
 */
@ApiTags("sections")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller("sections")
export class SectionsController {
  constructor(private readonly catalog: SectionCatalog) {}

  @Get()
  @ApiOperation({ summary: "Section catalog (metadata only — fetch detail for blocks)" })
  async list() {
    return { items: this.catalog.all(), categories: this.catalog.categories() };
  }

  @Get(":sectionId")
  @ApiOperation({ summary: "One section including its validated block tree" })
  async detail(@Param("sectionId") sectionId: string) {
    return this.catalog.get(sectionId);
  }
}