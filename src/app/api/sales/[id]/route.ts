import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { apiError, AppError } from "@/lib/errors";
import { saleUpdateSchema } from "@/lib/validators";
import { writeAudit } from "@/lib/audit";
import { withTransactionRetry } from "@/lib/concurrency";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  try {
    const session = await requireSession(); const { id } = await context.params; const input = saleUpdateSchema.parse(await request.json());
    const existing = await db.sale.findFirst({ where: { id, businessId: session.businessId }, include: { items: { include: { product: true, variant: true, comboComponents: { include: { product: true, variant: true } }, inputConsumptions: { include: { input: true } } } } } });
    if (!existing) throw new AppError("Venta no encontrada.", 404, "NOT_FOUND");
    if (input.action === "UPDATE") {
      if (existing.status !== "COMPLETED") throw new AppError("No se puede editar una venta anulada.", 409);
      if (input.customerId) {
        const customer = await db.customer.count({ where: { id: input.customerId, businessId: session.businessId, active: true } });
        if (!customer) throw new AppError("El cliente no existe.", 422);
      }
      const updated = await withTransactionRetry(() => db.$transaction(async (tx) => {
        const claimed = await tx.sale.updateMany({ where: { id, businessId: session.businessId, status: "COMPLETED" }, data: { customerId: input.customerId || null, paymentMethod: input.paymentMethod, notes: input.notes } });
        if (claimed.count !== 1) throw new AppError("La venta cambió mientras la editabas.", 409, "CONCURRENT_UPDATE");
        await writeAudit(tx, { businessId: session.businessId, userId: session.userId, action: "UPDATE", entity: "SALE", entityId: id, summary: `Actualizó la venta ${existing.number}`, data: { paymentMethod: input.paymentMethod } });
        return tx.sale.findUniqueOrThrow({ where: { id } });
      }, { isolationLevel: "ReadCommitted", timeout: 20_000 }), 3);
      return NextResponse.json({ ...updated, subtotal: Number(updated.subtotal), discount: Number(updated.discount), total: Number(updated.total) });
    }
    if (existing.status !== "COMPLETED") throw new AppError("La venta ya está anulada.", 409, "ALREADY_VOIDED");
    const updated = await withTransactionRetry(() => db.$transaction(async (tx) => {
      const claimed = await tx.sale.updateMany({ where: { id, businessId: session.businessId, status: "COMPLETED" }, data: { status: "VOIDED", voidedAt: new Date(), notes: [existing.notes, `Motivo de anulación: ${input.reason}`].filter(Boolean).join("\n") } });
      if (claimed.count !== 1) throw new AppError("La venta ya fue procesada por otro usuario.", 409, "CONCURRENT_UPDATE");
      for (const item of existing.items) {
        if (item.variant && item.variant.trackStock) {
          const quantity = Number(item.quantity);
          const restored = await tx.productVariant.updateMany({ where: { id: item.variant.id, businessId: session.businessId }, data: { stock: { increment: quantity } } });
          if (restored.count !== 1) throw new AppError("No se pudo restaurar la variante de la venta.", 409, "VARIANT_SCOPE_ERROR");
          const fresh = await tx.productVariant.findUniqueOrThrow({ where: { id: item.variant.id } }); const after = Number(fresh.stock);
          await tx.inventoryMovement.create({ data: { businessId: session.businessId, productId: item.variant.productId, variantId: item.variant.id, userId: session.userId, saleId: id, type: "VOID", quantity, stockBefore: after - quantity, stockAfter: after, note: `Anulación ${existing.number}` } });
        } else if (item.product && item.product.type === "PRODUCT" && item.product.trackStock) {
          const quantity = Number(item.quantity);
          const restored = await tx.product.updateMany({ where: { id: item.product.id, businessId: session.businessId }, data: { stock: { increment: quantity } } });
          if (restored.count !== 1) throw new AppError("No se pudo restaurar un producto de la venta.", 409, "PRODUCT_SCOPE_ERROR");
          const fresh = await tx.product.findFirstOrThrow({ where: { id: item.product.id, businessId: session.businessId } });
          const after = Number(fresh.stock);
          await tx.inventoryMovement.create({ data: { businessId: session.businessId, productId: item.product.id, userId: session.userId, saleId: id, type: "VOID", quantity, stockBefore: after - quantity, stockAfter: after, note: `Anulación ${existing.number}` } });
        }
        for (const component of item.comboComponents) {
          if (component.variant && component.variant.trackStock) {
            const quantity = Number(component.quantity);
            const restored = await tx.productVariant.updateMany({ where: { id: component.variant.id, businessId: session.businessId }, data: { stock: { increment: quantity } } });
            if (restored.count !== 1) throw new AppError("No se pudo restaurar una variante del combo.", 409, "VARIANT_SCOPE_ERROR");
            const fresh = await tx.productVariant.findUniqueOrThrow({ where: { id: component.variant.id } }); const after = Number(fresh.stock);
            await tx.inventoryMovement.create({ data: { businessId: session.businessId, productId: component.variant.productId, variantId: component.variant.id, userId: session.userId, saleId: id, type: "VOID_COMBO", quantity, stockBefore: after - quantity, stockAfter: after, note: `Anulación ${existing.number}` } });
            continue;
          }
          if (!component.product || component.product.type !== "PRODUCT" || !component.product.trackStock) continue;
          const quantity = Number(component.quantity);
          const restored = await tx.product.updateMany({ where: { id: component.product.id, businessId: session.businessId }, data: { stock: { increment: quantity } } });
          if (restored.count !== 1) throw new AppError("No se pudo restaurar un producto del combo.", 409, "PRODUCT_SCOPE_ERROR");
          const fresh = await tx.product.findFirstOrThrow({ where: { id: component.product.id, businessId: session.businessId } });
          const after = Number(fresh.stock);
          await tx.inventoryMovement.create({ data: { businessId: session.businessId, productId: component.product.id, userId: session.userId, saleId: id, type: "VOID_COMBO", quantity, stockBefore: after - quantity, stockAfter: after, note: `Anulación ${existing.number}` } });
        }
        for (const consumption of item.inputConsumptions) {
          if (!consumption.inputId) continue;
          const quantity = Number(consumption.quantity);
          const restored = await tx.product.updateMany({ where: { id: consumption.inputId, businessId: session.businessId, type: "INPUT" }, data: { stock: { increment: quantity } } });
          if (restored.count !== 1) throw new AppError("No se pudo restaurar un insumo consumido.", 409, "INPUT_SCOPE_ERROR");
          const fresh = await tx.product.findFirstOrThrow({ where: { id: consumption.inputId, businessId: session.businessId } });
          const after = Number(fresh.stock);
          await tx.inventoryMovement.create({ data: { businessId: session.businessId, productId: consumption.inputId, userId: session.userId, saleId: id, type: "VOID_INPUT", quantity, stockBefore: after - quantity, stockAfter: after, unitCost: consumption.unitCost, note: `Anulación ${existing.number}` } });
        }
      }
      await writeAudit(tx, { businessId: session.businessId, userId: session.userId, action: "VOID", entity: "SALE", entityId: id, summary: `Anuló la venta ${existing.number}`, data: { reason: input.reason } });
      return tx.sale.findUniqueOrThrow({ where: { id } });
    }, { isolationLevel: "ReadCommitted", timeout: 20_000 }), 3);
    return NextResponse.json({ ...updated, subtotal: Number(updated.subtotal), discount: Number(updated.discount), total: Number(updated.total) });
  } catch (error) { return apiError(error); }
}
