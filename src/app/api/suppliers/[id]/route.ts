import { withAuthorization } from "@/lib/authorization";
import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { apiError, AppError } from "@/lib/errors";
import { supplierSchema } from "@/lib/validators";
import { writeAudit } from "@/lib/audit";

type Context = { params: Promise<{ id: string }> };

async function handlePATCH(request: Request, context: Context) {
  try {
    const session = await requireSession(); const { id } = await context.params; const input = supplierSchema.parse(await request.json());
    const existing = await db.supplier.findFirst({ where: { id, businessId: session.businessId, active: true } });
    if (!existing) throw new AppError("Proveedor no encontrado.", 404, "NOT_FOUND");
    const validCount = await db.product.count({ where: { businessId: session.businessId, id: { in: input.productIds }, active: true } });
    if (validCount !== input.productIds.length) throw new AppError("Uno de los productos no pertenece al negocio.", 422);
    const supplier = await db.$transaction(async (tx) => {
      await tx.supplierProduct.deleteMany({ where: { businessId: session.businessId, supplierId: id } });
      const updated = await tx.supplier.update({ where: { id }, data: { name: input.name, phone: input.phone, email: input.email, notes: input.notes, products: { create: input.productIds.map((productId) => ({ businessId: session.businessId, productId })) } }, include: { products: { include: { product: true } } } });
      await writeAudit(tx, { businessId: session.businessId, userId: session.userId, action: "UPDATE", entity: "SUPPLIER", entityId: id, summary: `Actualizó el proveedor ${updated.name}` });
      return updated;
    });
    return NextResponse.json({ ...supplier, products: supplier.products.map((link) => link.product) });
  } catch (error) { return apiError(error); }
}

async function handleDELETE(_: Request, context: Context) {
  try {
    const session = await requireSession(); const { id } = await context.params;
    const existing = await db.supplier.findFirst({ where: { id, businessId: session.businessId, active: true } });
    if (!existing) throw new AppError("Proveedor no encontrado.", 404, "NOT_FOUND");
    await db.$transaction(async (tx) => {
      await tx.supplier.update({ where: { id }, data: { active: false } });
      await writeAudit(tx, { businessId: session.businessId, userId: session.userId, action: "ARCHIVE", entity: "SUPPLIER", entityId: id, summary: `Archivó el proveedor ${existing.name}` });
    });
    return NextResponse.json({ ok: true });
  } catch (error) { return apiError(error); }
}

export const PATCH = withAuthorization("/api/suppliers/[id]", "PATCH", handlePATCH);
export const DELETE = withAuthorization("/api/suppliers/[id]", "DELETE", handleDELETE);
