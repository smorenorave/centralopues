import { withAuthorization } from "@/lib/authorization";
import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { apiError, AppError } from "@/lib/errors";
import { saleUpdateSchema } from "@/lib/validators";
import { writeAudit } from "@/lib/audit";
import { lockBankBusiness } from "@/lib/bank-reconciliation";
import { withTransactionRetry } from "@/lib/concurrency";
import { voidSale } from "@/lib/sale-removal";

type Context = { params: Promise<{ id: string }> };

async function handlePATCH(request: Request, context: Context) {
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
        await lockBankBusiness(tx, session.businessId);
    const linkedAppointment=await tx.appointment.findFirst({where:{businessId:session.businessId,saleId:id}});
    if(linkedAppointment && (input.customerId !== existing.customerId || input.paymentMethod !== existing.paymentMethod)) throw new AppError("La venta está vinculada a una cita. Conserva cliente y condición de pago; para anularla primero cancela la reserva pendiente. Una atención realizada conserva su venta.",409);

        if (input.customerId !== existing.customerId && await tx.customerBond.count({ where: { businessId: session.businessId, saleItem: { saleId: id } } })) throw new AppError("Esta venta tiene bonos asociados. No se puede cambiar su cliente.", 409);
        const payments = await tx.salePayment.findMany({ where: { saleId: id, businessId: session.businessId } });
        if (payments.length && input.paymentMethod !== existing.paymentMethod && (input.paymentMethod === "CREDIT" || existing.paymentMethod === "CREDIT")) throw new AppError("La venta tiene cobros registrados. Conserva la condición de crédito y registra los abonos por separado.", 422);
        const claimed = await tx.sale.updateMany({ where: { id, businessId: session.businessId, status: "COMPLETED" }, data: { customerId: input.customerId || null, paymentMethod: input.paymentMethod, notes: input.notes } });
        if (claimed.count !== 1) throw new AppError("La venta cambió mientras la editabas.", 409, "CONCURRENT_UPDATE");
        if (payments.length && input.paymentMethod !== existing.paymentMethod) await tx.salePayment.updateMany({ where: { saleId: id, businessId: session.businessId }, data: { paymentMethod: input.paymentMethod } });
        await writeAudit(tx, { businessId: session.businessId, userId: session.userId, action: "UPDATE", entity: "SALE", entityId: id, summary: `Actualizó la venta ${existing.number}`, data: { paymentMethod: input.paymentMethod } });
        return tx.sale.findUniqueOrThrow({ where: { id } });
      }, { isolationLevel: "ReadCommitted", timeout: 20_000 }), 3);
      return NextResponse.json({ ...updated, subtotal: Number(updated.subtotal), discount: Number(updated.discount), total: Number(updated.total) });
    }
    const updated = await voidSale(session, id, input.reason);
    return NextResponse.json({ ...updated, subtotal: Number(updated.subtotal), discount: Number(updated.discount), total: Number(updated.total) });
  } catch (error) { return apiError(error); }
}

export const PATCH = withAuthorization("/api/sales/[id]", "PATCH", handlePATCH);
