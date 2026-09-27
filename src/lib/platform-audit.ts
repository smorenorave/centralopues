import type { Prisma, PrismaClient } from "@/generated/prisma-client";

type DbClient = PrismaClient | Prisma.TransactionClient;

export function writePlatformAudit(
  client: DbClient,
  input: {
    platformAdminId: string;
    businessId?: string | null;
    supportSessionId?: string | null;
    action: string;
    entity: string;
    entityId?: string | null;
    summary: string;
    data?: unknown;
  },
) {
  return client.platformAdminAuditLog.create({
    data: {
      platformAdminId: input.platformAdminId,
      businessId: input.businessId,
      supportSessionId: input.supportSessionId,
      action: input.action,
      entity: input.entity,
      entityId: input.entityId,
      summary: input.summary,
      dataJson: input.data === undefined ? undefined : JSON.stringify(input.data),
    },
  });
}
