import { withAuthorization } from "@/lib/authorization";
import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { apiError, AppError } from "@/lib/errors";
import { isScheduledActive } from "@/lib/promotions";
import { promotionSchema } from "@/lib/validators";
import { assertNoDirectPromotionConflicts } from "@/lib/promotion-assignments";
import { parseVariantAttributes, variantLabel } from "@/lib/product-variants";

type Context = { params: Promise<{ id: string }> };
const include = { products: { include: { product: { select: { id: true, name: true, sku: true, price: true } } } }, variants: { include: { variant: { select: { id: true, productId: true, name: true, sku: true, attributesJson: true, product: { select: { name: true } } } } } } } as const;
function serialize<T extends { fixedPrice: unknown; discountPercent: unknown; startsAt: Date | null; endsAt: Date | null; active: boolean; products: Array<{ product: { price: unknown } }>; variants: Array<{ variant: { id: string; productId: string; name: string | null; sku: string; attributesJson: string; product: { name: string } } }> }>(promotion: T) { return { ...promotion, fixedPrice: promotion.fixedPrice == null ? null : Number(promotion.fixedPrice), discountPercent: promotion.discountPercent == null ? null : Number(promotion.discountPercent), effective: isScheduledActive(promotion), products: promotion.products.map((link) => ({ ...link.product, price: Number(link.product.price) })), variants: promotion.variants.map((link) => ({ id: link.variant.id, productId: link.variant.productId, sku: link.variant.sku, name: `${link.variant.product.name} · ${variantLabel(parseVariantAttributes(link.variant.attributesJson), link.variant.name)}` })) }; }

async function handlePATCH(request: Request, context: Context) {
  try {
    const session = await requireSession(); const { id } = await context.params; const input = promotionSchema.parse(await request.json());
    const existing = await db.promotion.findFirst({ where: { id, businessId: session.businessId } });
    if (!existing) throw new AppError("Promoción no encontrada.", 404, "NOT_FOUND");
    const productIds = [...new Set(input.productIds)];
    const variantIds = [...new Set(input.variantIds)];
    const count = await db.product.count({ where: { id: { in: productIds }, businessId: session.businessId, active: true, type: { in: ["PRODUCT", "SERVICE"] } } });
    if (count !== productIds.length) throw new AppError("Uno de los productos no pertenece al negocio.", 422);
    if (await db.productVariant.count({ where: { id: { in: variantIds }, businessId: session.businessId, active: true } }) !== variantIds.length) throw new AppError("Una de las variantes no pertenece al negocio.", 422);
    const record = await db.$transaction(async (tx) => {
      await assertNoDirectPromotionConflicts(tx, { businessId: session.businessId, productIds, variantIds, active: input.active, endsAt: input.endsAt, excludePromotionId: id });
      await tx.promotionProduct.deleteMany({ where: { businessId: session.businessId, promotionId: id } });
      await tx.promotionVariant.deleteMany({ where: { businessId: session.businessId, promotionId: id } });
      const updated = await tx.promotion.update({ where: { id }, data: { name: input.name, type: input.type, fixedPrice: input.type === "FIXED_PRICE" ? input.fixedPrice : null, discountPercent: input.type === "PERCENTAGE" ? input.discountPercent : null, startsAt: input.startsAt, endsAt: input.endsAt, active: input.active, applyToChildren: input.applyToChildren } });
      if (productIds.length) await tx.promotionProduct.createMany({ data: productIds.map((productId) => ({ businessId: session.businessId, promotionId: id, productId })) });
      if (variantIds.length) await tx.promotionVariant.createMany({ data: variantIds.map((variantId) => ({ businessId: session.businessId, promotionId: id, variantId })) });
      await writeAudit(tx, { businessId: session.businessId, userId: session.userId, action: "UPDATE", entity: "PROMOTION", entityId: id, summary: `Actualizó la promoción ${updated.name}` });
      return tx.promotion.findUniqueOrThrow({ where: { id }, include });
    });
    return NextResponse.json(serialize(record));
  } catch (error) { return apiError(error); }
}

async function handleDELETE(_: Request, context: Context) {
  try {
    const session = await requireSession(); const { id } = await context.params;
    const existing = await db.promotion.findFirst({ where: { id, businessId: session.businessId } });
    if (!existing) throw new AppError("Promoción no encontrada.", 404, "NOT_FOUND");
    await db.$transaction(async (tx) => { const removed = await tx.promotion.deleteMany({ where: { id, businessId: session.businessId } }); if (removed.count !== 1) throw new AppError("La promoción ya no está disponible.", 409, "PROMOTION_ALREADY_DELETED"); await writeAudit(tx, { businessId: session.businessId, userId: session.userId, action: "DELETE", entity: "PROMOTION", entityId: id, summary: `Eliminó la promoción ${existing.name}` }); });
    return NextResponse.json({ ok: true });
  } catch (error) { return apiError(error); }
}

export const PATCH = withAuthorization("/api/promotions/[id]", "PATCH", handlePATCH);
export const DELETE = withAuthorization("/api/promotions/[id]", "DELETE", handleDELETE);
