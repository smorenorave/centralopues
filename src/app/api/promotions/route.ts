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

const include = { products: { include: { product: { select: { id: true, name: true, sku: true, price: true } } } }, variants: { include: { variant: { select: { id: true, productId: true, name: true, sku: true, attributesJson: true, product: { select: { name: true } } } } } } } as const;

function serialize<T extends { fixedPrice: unknown; discountPercent: unknown; startsAt: Date | null; endsAt: Date | null; active: boolean; products: Array<{ product: { price: unknown } }>; variants: Array<{ variant: { id: string; productId: string; name: string | null; sku: string; attributesJson: string; product: { name: string } } }> }>(promotion: T) {
  return { ...promotion, fixedPrice: promotion.fixedPrice == null ? null : Number(promotion.fixedPrice), discountPercent: promotion.discountPercent == null ? null : Number(promotion.discountPercent), effective: isScheduledActive(promotion), products: promotion.products.map((link) => ({ ...link.product, price: Number(link.product.price) })), variants: promotion.variants.map((link) => ({ id: link.variant.id, productId: link.variant.productId, sku: link.variant.sku, name: `${link.variant.product.name} · ${variantLabel(parseVariantAttributes(link.variant.attributesJson), link.variant.name)}` })) };
}

async function handleGET() {
  try {
    const session = await requireSession();
    const records = await db.promotion.findMany({ where: { businessId: session.businessId }, include, orderBy: [{ active: "desc" }, { createdAt: "desc" }] });
    return NextResponse.json(records.map(serialize));
  } catch (error) { return apiError(error); }
}

async function handlePOST(request: Request) {
  try {
    const session = await requireSession();
    const input = promotionSchema.parse(await request.json());
    const productIds = [...new Set(input.productIds)];
    const variantIds = [...new Set(input.variantIds)];
    const count = await db.product.count({ where: { id: { in: productIds }, businessId: session.businessId, active: true, type: { in: ["PRODUCT", "SERVICE"] } } });
    if (count !== productIds.length) throw new AppError("Uno de los productos no pertenece al negocio o no está disponible.", 422);
    if (await db.productVariant.count({ where: { id: { in: variantIds }, businessId: session.businessId, active: true } }) !== variantIds.length) throw new AppError("Una de las variantes no pertenece al negocio o no está disponible.", 422);
    const record = await db.$transaction(async (tx) => {
      await assertNoDirectPromotionConflicts(tx, { businessId: session.businessId, productIds, variantIds, active: input.active, endsAt: input.endsAt });
      const created = await tx.promotion.create({ data: { businessId: session.businessId, name: input.name, type: input.type, fixedPrice: input.type === "FIXED_PRICE" ? input.fixedPrice : null, discountPercent: input.type === "PERCENTAGE" ? input.discountPercent : null, startsAt: input.startsAt, endsAt: input.endsAt, active: input.active, applyToChildren: input.applyToChildren } });
      if (productIds.length) await tx.promotionProduct.createMany({ data: productIds.map((productId) => ({ businessId: session.businessId, promotionId: created.id, productId })) });
      if (variantIds.length) await tx.promotionVariant.createMany({ data: variantIds.map((variantId) => ({ businessId: session.businessId, promotionId: created.id, variantId })) });
      await writeAudit(tx, { businessId: session.businessId, userId: session.userId, action: "CREATE", entity: "PROMOTION", entityId: created.id, summary: `Creó la promoción ${created.name}`, data: { productCount: productIds.length } });
      return tx.promotion.findUniqueOrThrow({ where: { id: created.id }, include });
    });
    return NextResponse.json(serialize(record), { status: 201 });
  } catch (error) { return apiError(error); }
}

export const GET = withAuthorization("/api/promotions", "GET", handleGET);
export const POST = withAuthorization("/api/promotions", "POST", handlePOST);
