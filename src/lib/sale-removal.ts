import type { Prisma } from "@/generated/prisma-client";
import type { Session } from "./session-token";
import { db } from "./db";
import { AppError } from "./errors";
import { lockBankBusiness } from "./bank-reconciliation";
import { withTransactionRetry } from "./concurrency";
import { saleUpdateSchema } from "./validators";
import { writeAudit } from "./audit";
import { assertSaleNotReconciled, saleRemovalPlan } from "./sale-removal-rules";

export async function voidSaleInTransaction(tx: Prisma.TransactionClient, session: Session, id: string, reason: string) {
  if (session.role !== "ADMIN") throw new AppError("Solo un administrador puede eliminar ventas.", 403, "FORBIDDEN");
  const input = saleUpdateSchema.parse({ action: "VOID", reason });
  if (input.action !== "VOID") throw new AppError("Operación no válida.", 422);
  await lockBankBusiness(tx, session.businessId);
  const existing = await tx.sale.findFirst({ where: { id, businessId: session.businessId }, include: { payments: { select: { id: true } }, items: { include: { product: true, variant: true, comboComponents: { include: { product: true, variant: true } }, inputConsumptions: { include: { input: true } } } } } });
  if (!existing) throw new AppError("Venta no encontrada.", 404, "NOT_FOUND");
  const appointments = await tx.appointment.findMany({
    where: { businessId: session.businessId, OR: [{ saleId: id }, { items: { some: { bondLine: { bond: { saleItem: { saleId: id } } } } } }] },
    select: { id: true, status: true, activeSeconds: true, events: { select: { action: true } }, _count: { select: { procedures: true } } },
  });
  const plan = saleRemovalPlan(session.role, existing.status, appointments);
  const matches = await tx.bankMatch.findMany({ where: { businessId: session.businessId, status: "CONFIRMED" }, select: { paymentsJson: true } });
  assertSaleNotReconciled(id, existing.payments.map(p => p.id), matches);
  const claimed = await tx.sale.updateMany({ where: { id, businessId: session.businessId, status: "COMPLETED" }, data: { status: "VOIDED", voidedAt: new Date(), notes: [existing.notes, `Motivo de eliminación: ${input.reason}`].filter(Boolean).join("\n") } });
  if (claimed.count !== 1) throw new AppError("La venta ya fue procesada por otro usuario.", 409, "CONCURRENT_UPDATE");
  // Removing a record of delivered care must not recreate physically consumed stock.
  if (plan.restoreStock) {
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
  }
  await writeAudit(tx, { businessId: session.businessId, userId: session.userId, action: "VOID", entity: "SALE", entityId: id, summary: `Eliminó la venta ${existing.number}`, data: { reason: input.reason, appointmentIds: appointments.map(a => a.id), stockRestored: plan.restoreStock, paymentsPreserved: true } });
  return tx.sale.findUniqueOrThrow({ where: { id } });
}

export function voidSale(session: Session, id: string, reason: string) {
  return withTransactionRetry(() => db.$transaction(tx => voidSaleInTransaction(tx, session, id, reason), { isolationLevel: "ReadCommitted", timeout: 20_000 }), 3);
}
