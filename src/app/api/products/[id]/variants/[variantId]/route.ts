import { assertPermission, withAuthorization } from "@/lib/authorization";
import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { apiError, AppError } from "@/lib/errors";
import { normalizeVariantAttributes, serializeVariant, variantAttributeSignature } from "@/lib/product-variants";
import { productVariantSchema } from "@/lib/validators";

type Context = { params: Promise<{ id: string; variantId: string }> };
const include = {
  promotionLinks: { include: { promotion: true } },
  recipeInputs: { include: { input: { select: { id: true, name: true, sku: true, unit: true } } } },
} as const;

async function handlePATCH(request: Request, context: Context) {
  try {
    const session = await requireSession(); const { id, variantId } = await context.params; const input = productVariantSchema.parse(await request.json());
    const result = await db.$transaction(async (tx) => {
      const product = await tx.product.findFirst({ where: { id, businessId: session.businessId, active: true, type: "PRODUCT" }, include: { promotionLinks: { include: { promotion: true } }, recipeInputs: { include: { input: { select: { id: true, name: true, sku: true, unit: true } } } } } });
      const existing = await tx.productVariant.findFirst({ where: { id: variantId, productId: id, businessId: session.businessId } });
      if (!product || !existing) throw new AppError("Variante no encontrada.", 404, "NOT_FOUND");
      if(Number(existing.stock)!==(input.trackStock?input.stock:0)) assertPermission(session,"inventory.update");
      if(existing.active && !input.active) assertPermission(session,"catalog.delete");
      const attributes = normalizeVariantAttributes(input.attributes); const signature = variantAttributeSignature(attributes, input.name);
      if (await tx.productVariant.count({ where: { businessId: session.businessId, productId: id, attributeSignature: signature, id: { not: variantId } } })) throw new AppError("Ya existe una variante con esa combinación de atributos.", 409, "DUPLICATE_VARIANT");
      if (input.barcode && (await tx.product.count({ where: { businessId: session.businessId, barcode: input.barcode } }) || await tx.productVariant.count({ where: { businessId: session.businessId, barcode: input.barcode, id: { not: variantId } } }))) throw new AppError("El código de barras ya está asignado.", 409, "DUPLICATE_BARCODE");
      const recipeInputs = input.inheritInputs ? [] : input.inputs;
      const inputIds = [...new Set(recipeInputs.map((item) => item.inputId))];
      if (inputIds.length !== recipeInputs.length) throw new AppError("Un insumo no puede repetirse.", 422);
      if (inputIds.length && await tx.product.count({ where: { id: { in: inputIds }, businessId: session.businessId, active: true, type: "INPUT" } }) !== inputIds.length) throw new AppError("Uno de los insumos no pertenece al negocio.", 422);
      await tx.productVariantInput.deleteMany({ where: { businessId: session.businessId, variantId } });
      const updated = await tx.productVariant.update({ where: { id: variantId }, data: { name: input.name, barcode: input.barcode, attributesJson: JSON.stringify(attributes), attributeSignature: signature, description: input.description, cost: input.cost, price: input.price, taxRate: input.taxRate, weight: input.weight, stock: input.trackStock ? input.stock : 0, minStock: input.trackStock ? input.minStock : 0, trackStock: input.trackStock, inheritsRecipe: input.inheritInputs, active: input.active } });
      if (recipeInputs.length) await tx.productVariantInput.createMany({ data: recipeInputs.map((item) => ({ businessId: session.businessId, variantId, inputId: item.inputId, quantity: item.quantity })) });
      const before = Number(existing.stock); const after = Number(updated.stock);
      if (before !== after) await tx.inventoryMovement.create({ data: { businessId: session.businessId, productId: id, variantId, userId: session.userId, type: "ADJUSTMENT", quantity: after - before, stockBefore: before, stockAfter: after, unitCost: input.cost ?? product.cost, note: "Ajuste desde edición de variante" } });
      await writeAudit(tx, { businessId: session.businessId, userId: session.userId, action: "UPDATE", entity: "PRODUCT_VARIANT", entityId: variantId, summary: `Actualizó una variante de ${product.name}` });
      return { product, variant: await tx.productVariant.findUniqueOrThrow({ where: { id: variantId }, include }) };
    });
    return NextResponse.json(serializeVariant(result.product, result.variant));
  } catch (error) { return apiError(error); }
}

async function handleDELETE(_: Request, context: Context) {
  try {
    const session = await requireSession(); const { id, variantId } = await context.params;
    const variant = await db.productVariant.findFirst({ where: { id: variantId, productId: id, businessId: session.businessId, active: true }, include: { product: { select: { name: true } } } });
    if (!variant) throw new AppError("Variante no encontrada.", 404, "NOT_FOUND");
    await db.$transaction(async (tx) => { await tx.productVariant.update({ where: { id: variantId }, data: { active: false } }); await writeAudit(tx, { businessId: session.businessId, userId: session.userId, action: "ARCHIVE", entity: "PRODUCT_VARIANT", entityId: variantId, summary: `Archivó una variante de ${variant.product.name}` }); });
    return NextResponse.json({ ok: true });
  } catch (error) { return apiError(error); }
}

export const PATCH = withAuthorization("/api/products/[id]/variants/[variantId]", "PATCH", handlePATCH);
export const DELETE = withAuthorization("/api/products/[id]/variants/[variantId]", "DELETE", handleDELETE);
