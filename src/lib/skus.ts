import type { Prisma } from "@/generated/prisma-client";
import { AppError } from "./errors";

export function productSku(number: number) {
  return `PROD-${String(number).padStart(6, "0")}`;
}

export function variantSku(parentSku: string, number: number) {
  return `${parentSku}-V${String(number).padStart(3, "0")}`;
}

export async function allocateNextSku(tx: Prisma.TransactionClient, businessId: string, requestedSku?: string | null) {
  const sequence = await tx.$queryRaw<Array<{ nextSku: number }>>`
    SELECT nextSku FROM Business
    WHERE id = ${businessId} AND active = true AND deletedAt IS NULL
    FOR UPDATE
  `;
  if (!sequence.length) throw new AppError("El negocio no está disponible.", 404, "BUSINESS_NOT_FOUND");
  const current = Number(sequence[0].nextSku);
  if (requestedSku) {
    const match = /^PROD-(\d{6})$/.exec(requestedSku);
    if (!match) throw new AppError("El SKU debe usar el formato PROD-000001.", 422, "INVALID_SKU");
    if (await tx.product.count({ where: { businessId, sku: requestedSku } })) throw new AppError("El SKU ya está asignado.", 409, "DUPLICATE_SKU");
    const requestedNumber = Number(match[1]);
    if (requestedNumber >= current) await tx.business.update({ where: { id: businessId }, data: { nextSku: requestedNumber + 1 } });
    return requestedSku;
  }
  await tx.business.update({ where: { id: businessId }, data: { nextSku: { increment: 1 } } });
  return productSku(current);
}

export async function allocateNextVariantSku(tx: Prisma.TransactionClient, businessId: string, productId: string, requestedSku?: string | null) {
  const rows = await tx.$queryRaw<Array<{ sku: string; nextVariantSku: number }>>`
    SELECT sku, nextVariantSku FROM Product
    WHERE id = ${productId} AND businessId = ${businessId} AND active = true
    FOR UPDATE
  `;
  if (!rows.length) throw new AppError("El producto no está disponible.", 404, "PRODUCT_NOT_FOUND");
  const parentSku = rows[0].sku;
  const current = Number(rows[0].nextVariantSku);
  if (requestedSku) {
    const escapedParent = parentSku.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const match = new RegExp(`^${escapedParent}-V(\\d{3})$`).exec(requestedSku);
    if (!match) throw new AppError(`El SKU de variante debe usar el formato ${parentSku}-V001.`, 422, "INVALID_VARIANT_SKU");
    if (await tx.productVariant.count({ where: { businessId, sku: requestedSku } })) throw new AppError("El SKU de variante ya está asignado.", 409, "DUPLICATE_SKU");
    const requestedNumber = Number(match[1]);
    if (requestedNumber >= current) await tx.product.update({ where: { id: productId }, data: { nextVariantSku: requestedNumber + 1 } });
    return requestedSku;
  }
  await tx.product.update({ where: { id: productId }, data: { nextVariantSku: { increment: 1 } } });
  return variantSku(parentSku, current);
}
