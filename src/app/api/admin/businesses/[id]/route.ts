import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { apiError, AppError } from "@/lib/errors";
import { requirePlatformAdmin } from "@/lib/platform-auth";
import { writePlatformAudit } from "@/lib/platform-audit";
import { adminBusinessDeleteSchema, adminBusinessUpdateSchema } from "@/lib/validators";
import { softDeleteBusiness } from "@/lib/business-deletion";

const detailInclude = {
  users: { select: { id: true, name: true, email: true, phone: true, role: true, active: true, createdAt: true, updatedAt: true }, orderBy: { createdAt: "asc" as const } },
  subscription: { include: { plan: true } },
  auditLogs: { include: { user: { select: { name: true } } }, orderBy: { createdAt: "desc" as const }, take: 25 },
  platformAuditLogs: { include: { platformAdmin: { select: { name: true } } }, orderBy: { createdAt: "desc" as const }, take: 25 },
  systemEvents: { orderBy: { createdAt: "desc" as const }, take: 25 },
  supportSessions: { include: { platformAdmin: { select: { name: true } } }, orderBy: { startedAt: "desc" as const }, take: 15 },
  _count: { select: { users: true, products: true, customers: true, suppliers: true, sales: true, expenses: true } },
};

function serializeBusiness<T extends { subscription: null | { plan: { monthlyPrice: unknown } } }>(business: T) {
  return { ...business, logoPath: undefined, hasLogo: Boolean((business as T & { logoPath?: string | null }).logoPath), subscription: business.subscription ? { ...business.subscription, plan: { ...business.subscription.plan, monthlyPrice: Number(business.subscription.plan.monthlyPrice) } } : null };
}

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requirePlatformAdmin();
    const { id } = await params;
    const [business, plans] = await Promise.all([
      db.business.findUnique({ where: { id }, include: detailInclude }),
      db.plan.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
    ]);
    if (!business) throw new AppError("Negocio no encontrado.", 404, "BUSINESS_NOT_FOUND");
    return NextResponse.json({ business: serializeBusiness(business), plans: plans.map((plan) => ({ ...plan, monthlyPrice: Number(plan.monthlyPrice) })) });
  } catch (error) {
    return apiError(error);
  }
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requirePlatformAdmin();
    const { id } = await params;
    const input = adminBusinessUpdateSchema.parse(await request.json());
    const [existing, plan] = await Promise.all([
      db.business.findUnique({ where: { id }, include: { subscription: { include: { plan: true } } } }),
      db.plan.findFirst({ where: { code: input.planCode, active: true } }),
    ]);
    if (!existing) throw new AppError("Negocio no encontrado.", 404, "BUSINESS_NOT_FOUND");
    if (existing.deletedAt) throw new AppError("Restaura el negocio antes de modificarlo.", 409, "BUSINESS_DELETED");
    if (!plan) throw new AppError("El plan seleccionado no está disponible.", 422, "PLAN_NOT_FOUND");
    await db.$transaction(async (tx) => {
      const active = input.status === "ACTIVE";
      await tx.business.update({
        where: { id },
        data: {
          name: input.name, phone: input.phone, address: input.address, taxId: input.taxId,
          currency: input.currency, timezone: input.timezone, status: input.status, active,
          supportNotes: input.supportNotes,
          suspendedAt: active ? null : existing.suspendedAt ?? new Date(),
          suspensionReason: active ? null : input.suspensionReason,
        },
      });
      await tx.subscription.upsert({
        where: { businessId: id },
        update: { planId: plan.id, status: input.subscriptionStatus, endsAt: input.subscriptionEndsAt, autoRenew: input.autoRenew },
        create: { businessId: id, planId: plan.id, status: input.subscriptionStatus, endsAt: input.subscriptionEndsAt, autoRenew: input.autoRenew },
      });
      await writePlatformAudit(tx, {
        platformAdminId: admin.adminId, businessId: id, action: "UPDATE", entity: "BUSINESS", entityId: id,
        summary: `Actualizó la cuenta y suscripción de ${input.name}`,
        data: { before: { name: existing.name, status: existing.status, plan: existing.subscription?.plan.code, subscriptionStatus: existing.subscription?.status, endsAt: existing.subscription?.endsAt }, after: { name: input.name, status: input.status, plan: input.planCode, subscriptionStatus: input.subscriptionStatus, endsAt: input.subscriptionEndsAt } },
      });
    });
    const updated = await db.business.findUniqueOrThrow({ where: { id }, include: detailInclude });
    return NextResponse.json(serializeBusiness(updated));
  } catch (error) {
    return apiError(error);
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requirePlatformAdmin();
    const { id } = await params;
    const input = adminBusinessDeleteSchema.parse(await request.json());
    await softDeleteBusiness({ businessId: id, platformAdminId: admin.adminId, confirmationName: input.confirmationName });

    return NextResponse.json({ ok: true, message: "Negocio eliminado. La información quedó programada para eliminación definitiva en 30 días." });
  } catch (error) {
    return apiError(error);
  }
}
