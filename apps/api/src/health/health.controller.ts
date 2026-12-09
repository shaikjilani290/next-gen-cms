import { Controller, Get, Logger } from "@nestjs/common";
import { HealthCheck, HealthCheckService, MemoryHealthIndicator, TypeOrmHealthIndicator } from "@nestjs/terminus";
import { Public } from "../auth/decorators";
import { getBranding } from "@yourcms/config";

@Controller("health")
export class HealthController {
  private readonly logger = new Logger(HealthController.name);

  constructor(
    private readonly health: HealthCheckService,
    private readonly database: TypeOrmHealthIndicator,
    private readonly memory: MemoryHealthIndicator,
  ) {}

  @Public()
  @Get()
  @HealthCheck()
  check() {
    return this.health.check([
      () => this.database.pingCheck("database", { timeout: 3000 }),
      () => this.memory.checkHeap("memory_heap", 512 * 1024 * 1024),
    ]);
  }

  @Public()
  @Get("ready")
  ready() {
    const branding = getBranding();
    return { status: "ok", product: branding.name };
  }
}

