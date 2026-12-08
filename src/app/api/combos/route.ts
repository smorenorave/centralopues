import { withAuthorization } from "@/lib/authorization";
import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { apiError, AppError } from "@/lib/errors";
import { comboInclude, serializeCombo } from "@/lib/combos";
import { comboSchema } from "@/lib/validators";
import { allowedSaleTypes } from "@/lib/business-preferences";

async function handleGET(request: NextRequest) {
  try {
    const session = await requireSession(); const activeCatalog = request.nextUrl.searchParams.get("catalog") === "true";
    const business = await db.business.findUniqueOrThrow({ where: { id: session.businessId } });
    const records = await db.combo.findMany({ where: { businessId: session.businessId, deletedAt: null, ...(activeCatalog ? { active: true, items: { every: { product: { type: { in: allowedSaleTypes(business.businessMode) } } } } } : {}) }, include: comboInclude, orderBy: [{ active: "desc" }, { createdAt: "desc" }] });
    return NextResponse.json(records.map(serializeCombo).filter((combo) => !activeCatalog || (combo.effective && combo.items.every((item) => item.product.active))));
  } catch (error) { return apiError(error); }
}

async function handlePOST(request: Request) {
  try {
    const session = await requireSession(); const input = comboSchema.parse(await request.json()); const productIds = [...new Set(input.items.map((item) => item.productId))]; const variantIds = [...new Set(input.items.flatMap((item) => item.variantId ? [item.variantId] : []))];
    const [products, variants] = await Promise.all([
      db.product.findMany({ where: { id: { in: productIds }, businessId: session.businessId, active: true, type: { in: ["PRODUCT", "SERVICE"] } }, select: { id: true, type: true, productVariants: { where: { active: true }, select: { id: true } } } }),
      db.productVariant.findMany({ where: { id: { in: variantIds }, businessId: session.businessId, active: true }, select: { id: true, productId: true } }),
    ]);
    if (products.length !== productIds.length || variants.length !== variantIds.length) throw new AppError("Una de las referencias no pertenece al negocio o no está disponible.", 422);
    if (input.sessionPack && (!input.items.some(i => products.find(p => p.id === i.productId)?.type === "SERVICE") || input.items.some(i => products.find(p => p.id === i.productId)?.type === "SERVICE" && (!Number.isInteger(i.quantity) || !!i.variantId)))) throw new AppError("Un bono de sesiones necesita servicios sin variantes y cantidades enteras.", 422);
    const productMap = new Map(products.map((product) => [product.id, product])); const variantMap = new Map(variants.map((variant) => [variant.id, variant]));
    for (const item of input.items) { const variant = item.variantId ? variantMap.get(item.variantId) : null; if (variant && variant.productId !== item.productId) throw new AppError("Una variante no pertenece al producto indicado.", 422); if (!variant && productMap.get(item.productId)!.productVariants.length) throw new AppError("Selecciona una variante para cada producto que tenga presentaciones.", 422); }
    const record = await db.$transaction(async (tx) => {
      const created = await tx.combo.create({ data: { businessId: session.businessId, name: input.name, description: input.description, price: input.price, sessionPack: input.sessionPack, active: input.active, startsAt: input.startsAt, endsAt: input.endsAt } });
      await tx.comboItem.createMany({ data: input.items.map((item) => ({ businessId: session.businessId, comboId: created.id, productId: item.productId, variantId: item.variantId ?? null, quantity: item.quantity })) });
      await writeAudit(tx, { businessId: session.businessId, userId: session.userId, action: "CREATE", entity: "COMBO", entityId: created.id, summary: `Creó el combo ${created.name}`, data: { itemCount: input.items.length } });
      return tx.combo.findUniqueOrThrow({ where: { id: created.id }, include: comboInclude });
    });
    return NextResponse.json(serializeCombo(record), { status: 201 });
  } catch (error) { return apiError(error); }
}

export const GET = withAuthorization("/api/combos", "GET", handleGET);
export const POST = withAuthorization("/api/combos", "POST", handlePOST);
