import { Injectable, Logger } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { randomUUID } from "node:crypto";
import { AuditLog, Notification } from "../entities";

export interface AuditInput {
  action: string;
  actorUserId?: string | null;
  organizationId?: string | null;
  siteId?: string | null;
  resourceType?: string | null;
  resourceId?: string | null;
  metadata?: Record<string, unknown> | null;
  ipAddress?: string | null;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger("Audit");

  constructor(
    @InjectRepository(AuditLog) private readonly logs: Repository<AuditLog>,
    @InjectRepository(Notification) private readonly notifications: Repository<Notification>,
  ) {}

  async record(input: AuditInput): Promise<void> {
    try {
      await this.logs.save(
        this.logs.create({
          id: randomUUID(),
          actorUserId: input.actorUserId ?? null,
          organizationId: input.organizationId ?? null,
          siteId: input.siteId ?? null,
          action: input.action,
          resourceType: input.resourceType ?? null,
          resourceId: input.resourceId ?? null,
          metadata: input.metadata ?? null,
          ipAddress: input.ipAddress ?? null,
        }),
      );
    } catch (error) {
      this.logger.error(`Failed to write audit log for ${input.action}: ${(error as Error).message}`);
    }
  }

  async notify(input: {
    userId: string;
    organizationId?: string | null;
    type: string;
    title: string;
    body?: string;
    link?: string | null;
  }): Promise<void> {
    await this.notifications.save(
      this.notifications.create({
        id: randomUUID(),
        userId: input.userId,
        organizationId: input.organizationId ?? null,
        type: input.type,
        title: input.title.slice(0, 200),
        body: (input.body ?? "").slice(0, 1000),
        link: input.link ?? null,
      }),
    );
  }

  async list(params: { organizationId?: string; siteId?: string; page: number; pageSize: number }) {
    const where: Record<string, unknown> = {};
    if (params.organizationId) where.organizationId = params.organizationId;
    if (params.siteId) where.siteId = params.siteId;
    const [items, total] = await this.logs.findAndCount({
      where,
      order: { createdAt: "DESC" },
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
    });
    return { items, total };
  }
}

