import { withAuthorization } from "@/lib/authorization";
import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { apiError, AppError } from "@/lib/errors";
import { comboBulkSchema } from "@/lib/validators";

async function handlePOST(request: Request) {
  try {
    const session = await requireSession();
    const { combos } = comboBulkSchema.parse(await request.json());
    if (combos.some(c => c.sessionPack)) throw new AppError("Configura los bonos de sesiones individualmente desde Promociones.", 422);
    const productIds = [...new Set(combos.flatMap((combo) => combo.items.map((item) => item.productId)))];
    const variantIds = [...new Set(combos.flatMap((combo) => combo.items.flatMap((item) => item.variantId ? [item.variantId] : [])))];
    const [products, variants] = await Promise.all([
      db.product.findMany({ where: { id: { in: productIds }, businessId: session.businessId, active: true, type: { in: ["PRODUCT", "SERVICE"] } }, select: { id: true, productVariants: { where: { active: true }, select: { id: true } } } }),
      db.productVariant.findMany({ where: { id: { in: variantIds }, businessId: session.businessId, active: true }, select: { id: true, productId: true } }),
    ]);
    if (products.length !== productIds.length || variants.length !== variantIds.length) throw new AppError("Una de las referencias no pertenece al negocio o no está disponible.", 422);
    const productMap = new Map(products.map((product) => [product.id, product]));
    const variantMap = new Map(variants.map((variant) => [variant.id, variant]));
    for (const combo of combos) for (const item of combo.items) {
      const product = productMap.get(item.productId)!;
      const variant = item.variantId ? variantMap.get(item.variantId) : null;
      if (variant && variant.productId !== product.id) throw new AppError("Una variante no pertenece al producto indicado.", 422);
      if (!variant && product.productVariants.length) throw new AppError("Selecciona una variante para cada producto que tenga presentaciones.", 422);
    }
    const ids = await db.$transaction(async (tx) => {
      const createdIds: string[] = [];
      for (const input of combos) {
        const created = await tx.combo.create({ data: { businessId: session.businessId, name: input.name, description: input.description, price: input.price, active: input.active, startsAt: input.startsAt, endsAt: input.endsAt } });
        await tx.comboItem.createMany({ data: input.items.map((item) => ({ businessId: session.businessId, comboId: created.id, productId: item.productId, variantId: item.variantId ?? null, quantity: item.quantity })) });
        createdIds.push(created.id);
      }
      await writeAudit(tx, { businessId: session.businessId, userId: session.userId, action: "BULK_CREATE", entity: "COMBO", entityId: createdIds[0], summary: `Creó ${createdIds.length} combos desde el generador`, data: { comboIds: createdIds } });
      return createdIds;
    }, { timeout: 30_000 });
    return NextResponse.json({ created: ids.length, ids }, { status: 201 });
  } catch (error) { return apiError(error); }
}

export const POST = withAuthorization("/api/combos/bulk", "POST", handlePOST);
