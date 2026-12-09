import { Injectable, Logger } from "@nestjs/common";
import { Cron, CronExpression } from "@nestjs/schedule";
import { PagesService } from "./pages.service";

/** Promotes scheduled publications. The BullMQ worker runs the same sweep when deployed. */
@Injectable()
export class PagesScheduler {
  private readonly logger = new Logger("PagesScheduler");

  constructor(private readonly pages: PagesService) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async publishDue(): Promise<void> {
    try {
      const count = await this.pages.publishDue();
      if (count > 0) this.logger.log(`Published ${count} scheduled page(s)`);
    } catch (error) {
      this.logger.error(`Scheduled publish failed: ${(error as Error).message}`);
    }
  }
}
