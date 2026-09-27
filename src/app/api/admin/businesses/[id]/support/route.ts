import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { apiError, AppError } from "@/lib/errors";
import { requirePlatformAdmin } from "@/lib/platform-auth";
import { writePlatformAudit } from "@/lib/platform-audit";
import { supportAccessSchema } from "@/lib/validators";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requirePlatformAdmin();
    const { id: businessId } = await params;
    const input = supportAccessSchema.parse(await request.json());
    const business = await db.business.findUnique({ where: { id: businessId }, select: { id: true, name: true } });
    if (!business) throw new AppError("Negocio no encontrado.", 404, "BUSINESS_NOT_FOUND");
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
    const session = await db.$transaction(async (tx) => {
      await tx.supportSession.updateMany({ where: { platformAdminId: admin.adminId, businessId, status: "ACTIVE" }, data: { status: "ENDED", endedAt: new Date() } });
      const created = await tx.supportSession.create({ data: { platformAdminId: admin.adminId, businessId, reason: input.reason, expiresAt } });
      await writePlatformAudit(tx, { platformAdminId: admin.adminId, businessId, supportSessionId: created.id, action: "START_SUPPORT", entity: "SUPPORT_SESSION", entityId: created.id, summary: `Inició acceso de soporte de solo lectura a ${business.name}`, data: { reason: input.reason, expiresAt } });
      return created;
    });
    return NextResponse.json({ id: session.id, expiresAt: session.expiresAt, url: `/admin/negocios/${businessId}/vista?support=${session.id}` }, { status: 201 });
  } catch (error) {
    return apiError(error);
  }
}
