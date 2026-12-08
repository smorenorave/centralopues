import { withAuthorization } from "@/lib/authorization";
import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { apiError, AppError } from "@/lib/errors";
import { inventoryMovementSchema } from "@/lib/validators";
import { writeAudit } from "@/lib/audit";
import { withTransactionRetry } from "@/lib/concurrency";

async function handleGET(request: NextRequest) {
  try {
    const session = await requireSession();
    const productId = request.nextUrl.searchParams.get("productId") ?? undefined;
    const variantId = request.nextUrl.searchParams.get("variantId") ?? undefined;
    const movements = await db.inventoryMovement.findMany({
      where: { businessId: session.businessId, ...(productId ? { productId } : {}), ...(variantId ? { variantId } : {}) },
      include: { product: { select: { name: true, sku: true } }, variant: { select: { name: true, sku: true, attributesJson: true } }, supplier: { select: { name: true } }, user: { select: { name: true } } },
      orderBy: { createdAt: "desc" }, take: 200,
    });
    return NextResponse.json(movements.map((movement) => ({ ...movement, quantity: Number(movement.quantity), stockBefore: Number(movement.stockBefore), stockAfter: Number(movement.stockAfter), unitCost: movement.unitCost === null ? null : Number(movement.unitCost) })));
  } catch (error) { return apiError(error); }
}

async function handlePOST(request: Request) {
  try {
    const session = await requireSession(); const input = inventoryMovementSchema.parse(await request.json());
    const result = await withTransactionRetry(() => db.$transaction(async (tx) => {
      const product = await tx.product.findFirst({ where: { id: input.productId, businessId: session.businessId, active: true } });
      if (!product) throw new AppError("Producto no encontrado.", 404, "NOT_FOUND");
      const variant = input.variantId ? await tx.productVariant.findFirst({ where: { id: input.variantId, productId: product.id, businessId: session.businessId, active: true } }) : null;
      if (input.variantId && !variant) throw new AppError("Variante no encontrada.", 404, "NOT_FOUND");
      if (product.type === "SERVICE" || !(variant?.trackStock ?? product.trackStock)) throw new AppError("Esta referencia no maneja existencias.", 422);
      if (input.supplierId) {
        const supplier = await tx.supplier.findFirst({ where: { id: input.supplierId, businessId: session.businessId, active: true } });
        if (!supplier) throw new AppError("Proveedor no encontrado.", 404, "NOT_FOUND");
      }
      if (variant && input.type === "OUT") {
        const claimed = await tx.productVariant.updateMany({ where: { id: variant.id, productId: product.id, businessId: session.businessId, stock: { gte: input.quantity } }, data: { stock: { decrement: input.quantity } } });
        if (claimed.count !== 1) throw new AppError("Stock insuficiente o actualizado por otra operación.", 409, "INSUFFICIENT_STOCK");
      } else if (variant && input.type === "IN") {
        await tx.productVariant.update({ where: { id: variant.id }, data: { stock: { increment: input.quantity }, ...(input.unitCost !== null && input.unitCost !== undefined ? { cost: input.unitCost } : {}) } });
      } else if (variant) {
        const claimed = await tx.productVariant.updateMany({ where: { id: variant.id, productId: product.id, businessId: session.businessId, stock: variant.stock }, data: { stock: input.quantity } });
        if (claimed.count !== 1) throw new AppError("El inventario cambió mientras realizabas el conteo. Recarga y vuelve a intentarlo.", 409, "CONCURRENT_UPDATE");
      } else if (input.type === "OUT") {
        const claimed = await tx.product.updateMany({ where: { id: product.id, businessId: session.businessId, stock: { gte: input.quantity } }, data: { stock: { decrement: input.quantity } } });
        if (claimed.count !== 1) throw new AppError("Stock insuficiente o actualizado por otra operación.", 409, "INSUFFICIENT_STOCK");
      } else if (input.type === "IN") {
        await tx.product.updateMany({ where: { id: product.id, businessId: session.businessId }, data: { stock: { increment: input.quantity }, ...(input.unitCost !== null && input.unitCost !== undefined ? { cost: input.unitCost } : {}) } });
      } else {
        const claimed = await tx.product.updateMany({ where: { id: product.id, businessId: session.businessId, stock: product.stock }, data: { stock: input.quantity } });
        if (claimed.count !== 1) throw new AppError("El inventario cambió mientras realizabas el conteo. Recarga y vuelve a intentarlo.", 409, "CONCURRENT_UPDATE");
      }
      const updated = variant ? await tx.productVariant.findUniqueOrThrow({ where: { id: variant.id } }) : await tx.product.findUniqueOrThrow({ where: { id: product.id } });
      const after = Number(updated.stock);
      const before = input.type === "OUT" ? after + input.quantity : input.type === "IN" ? after - input.quantity : Number(variant?.stock ?? product.stock);
      if (input.type === "IN" && input.supplierId) {
        await tx.supplierProduct.upsert({
          where: { businessId_supplierId_productId: { businessId: session.businessId, supplierId: input.supplierId, productId: product.id } },
          create: { businessId: session.businessId, supplierId: input.supplierId, productId: product.id, lastCost: input.unitCost },
          update: { lastCost: input.unitCost },
        });
      }
      const signedQuantity = input.type === "OUT" ? -input.quantity : input.type === "ADJUSTMENT" ? after - before : input.quantity;
      const movement = await tx.inventoryMovement.create({ data: { businessId: session.businessId, productId: product.id, variantId: variant?.id ?? null, userId: session.userId, supplierId: input.supplierId || null, type: input.type, quantity: signedQuantity, stockBefore: before, stockAfter: after, unitCost: input.unitCost, note: input.note } });
      await writeAudit(tx, { businessId: session.businessId, userId: session.userId, action: "STOCK_CHANGE", entity: variant ? "PRODUCT_VARIANT" : "PRODUCT", entityId: variant?.id ?? product.id, summary: `${input.type === "IN" ? "Ingresó" : input.type === "OUT" ? "Retiró" : "Ajustó"} inventario de ${product.name}${variant ? ` (${variant.sku})` : ""}: ${before} → ${after}`, data: { movementId: movement.id, before, after } });
      return { movement, product: updated };
    }, { isolationLevel: "ReadCommitted", timeout: 20_000 }), 3);
    return NextResponse.json({ movement: { ...result.movement, quantity: Number(result.movement.quantity), stockBefore: Number(result.movement.stockBefore), stockAfter: Number(result.movement.stockAfter) }, stock: Number(result.product.stock) }, { status: 201 });
  } catch (error) { return apiError(error); }
}

export const GET = withAuthorization("/api/inventory/movements", "GET", handleGET);
export const POST = withAuthorization("/api/inventory/movements", "POST", handlePOST);
