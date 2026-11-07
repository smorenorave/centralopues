import { db } from "./db";
import { AppError } from "./errors";
import type { Prisma } from "@/generated/prisma-client";

export async function requireAppointmentsEnabled(businessId: string, client: Pick<Prisma.TransactionClient, "business"> = db) {
  const business = await client.business.findUnique({ where: { id: businessId }, select: { appointmentsEnabled: true } });
  if (!business?.appointmentsEnabled) throw new AppError("Citas está desactivado. Actívalo en Configuración del negocio.", 403, "MODULE_DISABLED");
}
