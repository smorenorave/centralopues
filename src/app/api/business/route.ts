import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { apiError, AppError } from "@/lib/errors";
import { businessSchema } from "@/lib/validators";

const businessSelect = { id: true, name: true, slug: true, phone: true, address: true, taxId: true, currency: true, timezone: true, logoPath: true, updatedAt: true } as const;

function serializeBusiness<T extends { id: string; logoPath: string | null; updatedAt: Date }>(business: T) {
  return { ...business, logoPath: undefined, logoUrl: business.logoPath ? `/api/business/logo?v=${business.updatedAt.getTime()}` : null };
}

export async function GET() {
  try {
    const session = await requireSession();
    const business = await db.business.findFirst({ where: { id: session.businessId, active: true }, select: businessSelect });
    if (!business) throw new AppError("Negocio no encontrado.", 404, "NOT_FOUND");
    return NextResponse.json(serializeBusiness(business));
  } catch (error) {
    return apiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const session = await requireSession();
    if (session.role !== "ADMIN") throw new AppError("Solo un administrador puede cambiar la configuración.", 403, "FORBIDDEN");
    const input = businessSchema.parse(await request.json());
    try { new Intl.DateTimeFormat("es", { timeZone: input.timezone }).format(); } catch { throw new AppError("La zona horaria no es válida.", 422); }
    const business = await db.$transaction(async (tx) => {
      const changed = await tx.business.updateMany({ where: { id: session.businessId, active: true }, data: input });
      if (changed.count !== 1) throw new AppError("Negocio no encontrado.", 404, "NOT_FOUND");
      await writeAudit(tx, { businessId: session.businessId, userId: session.userId, action: "UPDATE", entity: "BUSINESS", entityId: session.businessId, summary: "Actualizó la configuración del negocio" });
      return tx.business.findUniqueOrThrow({ where: { id: session.businessId }, select: businessSelect });
    });
    return NextResponse.json(serializeBusiness(business));
  } catch (error) {
    return apiError(error);
  }
}
