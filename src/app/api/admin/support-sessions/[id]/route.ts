import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { apiError, AppError } from "@/lib/errors";
import { requirePlatformAdmin } from "@/lib/platform-auth";
import { writePlatformAudit } from "@/lib/platform-audit";

export async function PATCH(_: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requirePlatformAdmin();
    const { id } = await params;
    const session = await db.supportSession.findFirst({ where: { id, platformAdminId: admin.adminId }, include: { business: { select: { name: true } } } });
    if (!session) throw new AppError("Acceso de soporte no encontrado.", 404, "SUPPORT_NOT_FOUND");
    if (session.status === "ACTIVE") {
      await db.$transaction(async (tx) => {
        await tx.supportSession.update({ where: { id }, data: { status: "ENDED", endedAt: new Date() } });
        await writePlatformAudit(tx, { platformAdminId: admin.adminId, businessId: session.businessId, supportSessionId: id, action: "END_SUPPORT", entity: "SUPPORT_SESSION", entityId: id, summary: `Finalizó el acceso de soporte a ${session.business.name}` });
      });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError(error);
  }
}
