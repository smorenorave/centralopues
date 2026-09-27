import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { apiError, AppError } from "@/lib/errors";
import { requirePlatformAdmin } from "@/lib/platform-auth";
import { writePlatformAudit } from "@/lib/platform-audit";
import { businessRanges } from "@/lib/dates";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requirePlatformAdmin();
    const { id } = await params;
    const session = await db.supportSession.findFirst({ where: { id, platformAdminId: admin.adminId }, include: { business: true } });
    if (!session) throw new AppError("Acceso de soporte no encontrado.", 404, "SUPPORT_NOT_FOUND");
    if (session.status !== "ACTIVE" || session.expiresAt <= new Date()) {
      if (session.status === "ACTIVE") await db.supportSession.update({ where: { id }, data: { status: "EXPIRED", endedAt: new Date() } });
      throw new AppError("El acceso de soporte terminó o expiró.", 410, "SUPPORT_EXPIRED");
    }
    const ranges = businessRanges(new Date(), session.business.timezone);
    const businessId = session.businessId;
    const [sales, expenses, products, customers, suppliers, recentSales, recentActivity] = await Promise.all([
      db.sale.aggregate({ where: { businessId, status: "COMPLETED", soldAt: { gte: ranges.month } }, _sum: { total: true }, _count: { _all: true } }),
      db.expense.aggregate({ where: { businessId, active: true, spentAt: { gte: ranges.month } }, _sum: { amount: true } }),
      db.product.findMany({ where: { businessId, active: true }, select: { id: true, name: true, sku: true, type: true, stock: true, minStock: true, trackStock: true }, orderBy: { name: "asc" } }),
      db.customer.count({ where: { businessId, active: true } }),
      db.supplier.count({ where: { businessId, active: true } }),
      db.sale.findMany({ where: { businessId }, select: { id: true, number: true, total: true, status: true, soldAt: true, customer: { select: { name: true } } }, orderBy: { soldAt: "desc" }, take: 8 }),
      db.auditLog.findMany({ where: { businessId }, include: { user: { select: { name: true } } }, orderBy: { createdAt: "desc" }, take: 12 }),
    ]);
    const lowStock = products.filter((product) => product.type !== "SERVICE" && product.trackStock && Number(product.stock) <= Number(product.minStock));
    await db.$transaction(async (tx) => {
      await tx.supportSession.update({ where: { id }, data: { viewCount: { increment: 1 }, lastViewedAt: new Date() } });
      await writePlatformAudit(tx, { platformAdminId: admin.adminId, businessId, supportSessionId: id, action: "SUPPORT_VIEW", entity: "BUSINESS", entityId: businessId, summary: `Consultó la vista operativa de ${session.business.name}` });
    });
    return NextResponse.json({
      support: { id, reason: session.reason, expiresAt: session.expiresAt },
      business: { id: businessId, name: session.business.name, phone: session.business.phone, address: session.business.address, currency: session.business.currency, timezone: session.business.timezone, status: session.business.status },
      metrics: { salesCount: sales._count._all, revenue: Number(sales._sum.total ?? 0), expenses: Number(expenses._sum.amount ?? 0), products: products.length, customers, suppliers, lowStock: lowStock.length },
      lowStock: lowStock.slice(0, 10).map((product) => ({ ...product, stock: Number(product.stock), minStock: Number(product.minStock) })),
      recentSales: recentSales.map((sale) => ({ ...sale, total: Number(sale.total) })),
      recentActivity,
    });
  } catch (error) {
    return apiError(error);
  }
}
