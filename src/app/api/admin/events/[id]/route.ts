import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { apiError, AppError } from "@/lib/errors";
import { requirePlatformAdmin } from "@/lib/platform-auth";
import { writePlatformAudit } from "@/lib/platform-audit";

export async function PATCH(_: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requirePlatformAdmin();
    const { id } = await params;
    const event = await db.systemEvent.findUnique({ where: { id } });
    if (!event) throw new AppError("Evento no encontrado.", 404, "EVENT_NOT_FOUND");
    await db.$transaction(async (tx) => {
      await tx.systemEvent.update({ where: { id }, data: { resolvedAt: new Date(), resolvedByAdminId: admin.adminId } });
      await writePlatformAudit(tx, { platformAdminId: admin.adminId, businessId: event.businessId, action: "RESOLVE", entity: "SYSTEM_EVENT", entityId: id, summary: `Marcó como resuelto el evento: ${event.message}` });
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError(error);
  }
}
