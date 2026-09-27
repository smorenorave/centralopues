import type { Prisma, PrismaClient } from "@/generated/prisma-client";

type DbClient = PrismaClient | Prisma.TransactionClient;

export function writeAudit(
  client: DbClient,
  input: {
    businessId: string;
    userId?: string;
    action: string;
    entity: string;
    entityId: string;
    summary: string;
    data?: unknown;
  },
) {
  return client.auditLog.create({
    data: {
      businessId: input.businessId,
      userId: input.userId,
      action: input.action,
      entity: input.entity,
      entityId: input.entityId,
      summary: input.summary,
      dataJson: input.data === undefined ? undefined : JSON.stringify(input.data),
    },
  });
}
