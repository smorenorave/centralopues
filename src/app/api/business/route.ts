import { assertPermission, withAuthorization } from "@/lib/authorization";
import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { apiError, AppError } from "@/lib/errors";
import { businessSchema } from "@/lib/validators";
import { readAppearance } from "@/lib/business-preferences";

const businessSelect = { id: true, name: true, slug: true, phone: true, address: true, taxId: true, currency: true, timezone: true, logoPath: true, updatedAt: true, businessMode: true, appointmentsEnabled: true, logoSize: true, appearanceJson: true } as const;

function serializeBusiness<T extends { id: string; logoPath: string | null; updatedAt: Date; appearanceJson: string | null }>(business: T) {
  return { ...business, appearanceJson: undefined, appearance: readAppearance(business.appearanceJson), logoPath: undefined, logoUrl: business.logoPath ? `/api/business/logo?v=${business.updatedAt.getTime()}` : null };
}

async function handleGET() {
  try {
    const session = await requireSession();
    const business = await db.business.findFirst({ where: { id: session.businessId, active: true }, select: businessSelect });
    if (!business) throw new AppError("Negocio no encontrado.", 404, "NOT_FOUND");
    return NextResponse.json(serializeBusiness(business));
  } catch (error) {
    return apiError(error);
  }
}

async function handlePATCH(request: Request) {
  try {
    const session = await requireSession();
    assertPermission(session,"settings.update");
    const input = businessSchema.parse(await request.json());
    try { new Intl.DateTimeFormat("es", { timeZone: input.timezone }).format(); } catch { throw new AppError("La zona horaria no es válida.", 422); }
    const business = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM Business WHERE id = ${session.businessId} FOR UPDATE`;
      const previous = await tx.business.findUniqueOrThrow({ where: { id: session.businessId }, select: businessSelect });
      const { appearance, ...data } = input;
      const changed = await tx.business.updateMany({ where: { id: session.businessId, active: true }, data: { ...data, ...(appearance ? { appearanceJson: JSON.stringify(appearance) } : {}) } });
      if (changed.count !== 1) throw new AppError("Negocio no encontrado.", 404, "NOT_FOUND");
      await writeAudit(tx, { businessId: session.businessId, userId: session.userId, action: "UPDATE", entity: "BUSINESS", entityId: session.businessId, summary: "Actualizó la configuración del negocio", data: { before: serializeBusiness(previous), after: input } });
      return tx.business.findUniqueOrThrow({ where: { id: session.businessId }, select: businessSelect });
    });
    return NextResponse.json(serializeBusiness(business));
  } catch (error) {
    return apiError(error);
  }
}

export const GET = withAuthorization("/api/business", "GET", handleGET);
export const PATCH = withAuthorization("/api/business", "PATCH", handlePATCH);
