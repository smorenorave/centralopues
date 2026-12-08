import { withAuthorization } from "@/lib/authorization";
import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { apiError, AppError } from "@/lib/errors";
import { comboInclude, serializeCombo } from "@/lib/combos";
import { comboSchema } from "@/lib/validators";

type Context = { params: Promise<{ id: string }> };
async function handlePATCH(request: Request, context: Context) {
  try {
    const session = await requireSession(); const { id } = await context.params; const input = comboSchema.parse(await request.json()); const existing = await db.combo.findFirst({ where: { id, businessId: session.businessId, deletedAt: null } });
    if (!existing) throw new AppError("Combo no encontrado.", 404, "NOT_FOUND");
    const productIds = [...new Set(input.items.map((item) => item.productId))]; const variantIds = [...new Set(input.items.flatMap((item) => item.variantId ? [item.variantId] : []))];
    const [products, variants] = await Promise.all([db.product.findMany({ where: { id: { in: productIds }, businessId: session.businessId, active: true, type: { in: ["PRODUCT", "SERVICE"] } }, select: { id: true, type: true, productVariants: { where: { active: true }, select: { id: true } } } }), db.productVariant.findMany({ where: { id: { in: variantIds }, businessId: session.businessId, active: true }, select: { id: true, productId: true } })]);
    if (products.length !== productIds.length || variants.length !== variantIds.length) throw new AppError("Una de las referencias no pertenece al negocio.", 422);
    if (input.sessionPack && (!input.items.some(i => products.find(p => p.id === i.productId)?.type === "SERVICE") || input.items.some(i => products.find(p => p.id === i.productId)?.type === "SERVICE" && (!Number.isInteger(i.quantity) || !!i.variantId)))) throw new AppError("Un bono de sesiones necesita servicios sin variantes y cantidades enteras.", 422);
    const productMap = new Map(products.map((product) => [product.id, product])); const variantMap = new Map(variants.map((variant) => [variant.id, variant]));
    for (const item of input.items) { const variant = item.variantId ? variantMap.get(item.variantId) : null; if (variant && variant.productId !== item.productId) throw new AppError("Una variante no pertenece al producto indicado.", 422); if (!variant && productMap.get(item.productId)!.productVariants.length) throw new AppError("Selecciona una variante para cada producto que tenga presentaciones.", 422); }
    const record = await db.$transaction(async (tx) => {
      await tx.comboItem.deleteMany({ where: { businessId: session.businessId, comboId: id } });
      const updated = await tx.combo.update({ where: { id }, data: { name: input.name, description: input.description, price: input.price, sessionPack: input.sessionPack, active: input.active, startsAt: input.startsAt, endsAt: input.endsAt } });
      await tx.comboItem.createMany({ data: input.items.map((item) => ({ businessId: session.businessId, comboId: id, productId: item.productId, variantId: item.variantId ?? null, quantity: item.quantity })) });
      await writeAudit(tx, { businessId: session.businessId, userId: session.userId, action: "UPDATE", entity: "COMBO", entityId: id, summary: `Actualizó el combo ${updated.name}` });
      return tx.combo.findUniqueOrThrow({ where: { id }, include: comboInclude });
    });
    return NextResponse.json(serializeCombo(record));
  } catch (error) { return apiError(error); }
}

async function handleDELETE(_: Request, context: Context) {
  try {
    const session = await requireSession(); const { id } = await context.params; const existing = await db.combo.findFirst({ where: { id, businessId: session.businessId, deletedAt: null } });
    if (!existing) throw new AppError("Combo no encontrado.", 404, "NOT_FOUND");
    await db.$transaction(async (tx) => { const removed = await tx.combo.updateMany({ where: { id, businessId: session.businessId, deletedAt: null }, data: { active: false, deletedAt: new Date() } }); if (removed.count !== 1) throw new AppError("El combo ya no está disponible.", 409, "COMBO_ALREADY_DELETED"); await writeAudit(tx, { businessId: session.businessId, userId: session.userId, action: "DELETE", entity: "COMBO", entityId: id, summary: `Eliminó el combo ${existing.name}` }); });
    return NextResponse.json({ ok: true });
  } catch (error) { return apiError(error); }
}

export const PATCH = withAuthorization("/api/combos/[id]", "PATCH", handlePATCH);
export const DELETE = withAuthorization("/api/combos/[id]", "DELETE", handleDELETE);
