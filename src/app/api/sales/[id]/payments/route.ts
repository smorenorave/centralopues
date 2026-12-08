import { withAuthorization } from "@/lib/authorization";
import { readRegisterReceipt } from "@/lib/read-register-receipt";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { apiError, AppError } from "@/lib/errors";
import { requireBankAdmin, lockBankBusiness } from "@/lib/bank-reconciliation";
import { writeAudit } from "@/lib/audit";
import { toCents } from "@/lib/money";
import { dateKey } from "@/lib/bank-core";
const schema = z.object({ requestKey:z.string().uuid().optional(), amount: z.number().positive().max(999999999999), paymentMethod: z.enum(["CASH", "CARD", "TRANSFER", "OTHER"]), reference: z.string().trim().max(120).nullable(), paidAt: z.iso.datetime() });
async function handlePOST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireBankAdmin(), { id } = await context.params, input = schema.parse(await request.json());
    if (toCents(input.amount) !== input.amount * 100 && Math.abs(toCents(input.amount) - input.amount * 100) > .001) throw new AppError("Usa máximo dos decimales.", 422);
    const paidAt = new Date(input.paidAt);
    if (paidAt > new Date()) throw new AppError("El cobro no puede tener una fecha futura.", 422);
    const payment = await db.$transaction(async (tx) => {
      await lockBankBusiness(tx, session.businessId);
      if(input.requestKey){const logs=await tx.auditLog.findMany({where:{businessId:session.businessId,entity:'SALE',entityId:id,action:'PAYMENT'}});const prior=logs.find(l=>JSON.parse(l.dataJson??'{}').requestKey===input.requestKey);if(prior){const saved=JSON.parse(prior.dataJson!);if(saved.amount!==input.amount||saved.paymentMethod!==input.paymentMethod||saved.paidAt!==input.paidAt||saved.reference!==input.reference)throw new AppError('La solicitud de pago ya existe con otros datos.',409);return {replayed:true,receipt:await readRegisterReceipt(tx,session.businessId,id,input.amount)};}}
      const sale = await tx.sale.findFirst({ where: { id, businessId: session.businessId, status: "COMPLETED" }, include: { payments: true } });
      if (!sale || sale.paymentMethod !== "CREDIT") throw new AppError("Solo puedes registrar abonos en una venta a crédito vigente.", 422);
      const business = await tx.business.findUniqueOrThrow({ where: { id: session.businessId }, select: { timezone: true } });
      if (dateKey(paidAt, business.timezone) < dateKey(sale.soldAt, business.timezone)) throw new AppError("El cobro no puede ser anterior a la venta.", 422);
      const collected = sale.payments.reduce((sum, p) => sum + toCents(Number(p.amount)), 0);
      if (collected + toCents(input.amount) > toCents(Number(sale.total))) throw new AppError("El abono supera el saldo de la venta.", 422);
      const paymentInput={amount:input.amount,paymentMethod:input.paymentMethod,reference:input.reference};
      const created = await tx.salePayment.create({ data: { ...paymentInput, paidAt, businessId: session.businessId, userId: session.userId, saleId: id } });
      await writeAudit(tx, { businessId: session.businessId, userId: session.userId, action: "PAYMENT", entity: "SALE", entityId: id, summary: `Registró un abono de ${sale.number}`, data: input });
      return {...created,receipt:await readRegisterReceipt(tx,session.businessId,id,input.amount)};
    });
    return NextResponse.json(payment, { status: 201 });
  } catch (error) { return apiError(error); }
}

export const POST = withAuthorization("/api/sales/[id]/payments", "POST", handlePOST);
