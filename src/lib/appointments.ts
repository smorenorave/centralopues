import { readRegisterReceipt } from "@/lib/read-register-receipt";
import { settleAppointment, type Settlement } from "./appointment-settlement";
import { billAppointment } from "./appointment-billing";
import type { Prisma } from "@/generated/prisma-client";
import { requireAppointmentsEnabled } from "./appointment-access";
import { db } from "./db";
import { appointmentDocuments, startProcedure } from "./consents";
import { consentAlert } from "./consent-rules";
import { AppError } from "./errors";
import { withTransactionRetry } from "./concurrency";
import { writeAudit } from "./audit";
import { getPromotionalPrice } from "./promotions";
import { can, serviceAllowed } from "./access-policy";
import { fromCents, toCents } from "./money";
import { appointmentSchema, effectiveSeconds, hoursSchema, localToUtc, reservedStates, transitions, withinHours } from "./appointment-rules";
import type { Session } from "./session-token";

export const appointmentInclude = { customer: { select: { id: true, name: true, phone: true } }, professional: { select: { id: true, name: true } }, items: { include: { bondLine: { select: { sessions: true, appointmentItems: { select: { id: true, appointment: { select: { startsAt: true, status: true } } } } } } } }, events: { include: { user: { select: { name: true } } }, orderBy: { createdAt: "asc" as const } } } satisfies Prisma.AppointmentInclude;
type Record = Prisma.AppointmentGetPayload<{ include: typeof appointmentInclude }>;
export function serializeAppointment(a: Record) {
 return { ...a, total: Number(a.total), effectiveSeconds: effectiveSeconds(a.activeSeconds, a.activeSince), items: a.items.map(({bondLine,...i}) => {
   const ordered = bondLine?.appointmentItems.filter(item => [...reservedStates, 'COMPLETED'].includes(item.appointment.status)).sort((x,y) => x.appointment.startsAt.getTime()-y.appointment.startsAt.getTime() || x.id.localeCompare(y.id)) ?? [];
   const position = ordered.findIndex(item => item.id === i.id);
   const sessionNumber = position < 0 ? null : position + 1;
   const sessionTotal = bondLine?.sessions ?? null;
   const name = bondLine ? i.name.replace(/\s*·\s*Una sesión/gi, '') + (sessionNumber ? ` · Sesión ${sessionNumber} de ${sessionTotal}` : ' · Sesión de bono liberada') : i.name;
   return {...i, name, sessionNumber, sessionTotal, price: Number(i.price), originalPrice: Number(i.originalPrice)};
 }) };
}

export async function lockSchedule(tx: Prisma.TransactionClient, businessId: string) {
  await tx.$queryRaw`SELECT id FROM Business WHERE id = ${businessId} FOR UPDATE`;
}
export function scheduleTransaction<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>) {
  return withTransactionRetry(() => db.$transaction(fn, { isolationLevel: "ReadCommitted", timeout: 20000 }), 3);
}
async function event(tx: Prisma.TransactionClient, session: Session, id: string, action: string) {
  await tx.appointmentEvent.create({ data: { businessId: session.businessId, appointmentId: id, userId: session.userId, action } });
  await writeAudit(tx, { businessId: session.businessId, userId: session.userId, entity: "APPOINTMENT", entityId: id, action, summary: `Cita: ${action}` });
}
export async function saveAppointment(session: Session, raw: unknown, id?: string, version?: number, transaction?: Prisma.TransactionClient) {
  const input = appointmentSchema.parse(raw), businessId = session.businessId;
  const execute = async (tx: Prisma.TransactionClient) => {
    await lockSchedule(tx, businessId);
    await requireAppointmentsEnabled(businessId, tx);
    if (!id) { const replay = await tx.appointment.findFirst({ where: { businessId, requestKey: input.requestKey }, include: appointmentInclude }); if (replay) return serializeAppointment(replay); }
    const old = id ? await tx.appointment.findFirst({ where: { id, businessId }, include: { items: true } }) : null;
    if (id && !old) throw new AppError("Cita no encontrada.", 404);
    if (old && (old.version !== version || old.status !== "SCHEDULED")) throw new AppError("La cita cambió o ya no se puede reprogramar. Actualiza la agenda.", 409);
    if (old?.saleId) throw new AppError("Esta cita tiene una venta asociada. Conserva sus servicios e importes; revisa la venta antes de modificarla.",409);
    if (old && await tx.consentSignature.count({ where: { businessId, appointmentId: old.id } })) throw new AppError("Esta cita ya tiene documentos firmados. Conserva la cita original y crea una nueva reserva para mantener la trazabilidad.", 409);
    const [business, settings, customer] = await Promise.all([
      tx.business.findUniqueOrThrow({ where: { id: businessId } }), tx.scheduleSettings.findUnique({ where: { businessId } }),
      tx.customer.findFirst({ where: { id: input.customerId, businessId, active: true } }),
    ]);
    if (!settings) throw new AppError("Configura los espacios y horarios antes de reservar.", 422);
    if (business.businessMode === "PRODUCTS") throw new AppError("Activa servicios en la modalidad del negocio para usar la agenda.", 422);
    if (!customer) throw new AppError("Cliente no disponible.", 422);
    let startsAt: Date;
    try { startsAt = localToUtc(input.localStart, business.timezone); } catch (e) { throw new AppError((e as Error).message, 422); }
    const duration = input.items.reduce((n, i) => n + i.durationMinutes, 0);
    if (duration > 720) throw new AppError("La cita no puede superar 12 horas.", 422);
    const endsAt = new Date(startsAt.getTime() + duration * 60000);
    if (!withinHours(startsAt, endsAt, business.timezone, hoursSchema.parse(JSON.parse(settings.hoursJson)))) throw new AppError("La cita queda fuera del horario de atención o atraviesa un descanso.", 409);
    const busy = await tx.appointment.findMany({ where: { businessId, id: { not: id ?? "" }, status: { in: reservedStates }, startsAt: { lt: endsAt }, endsAt: { gt: startsAt } } });
    if (busy.some(a => a.customerId === customer.id)) throw new AppError("El cliente ya tiene una cita en ese horario.", 409);
    const space = input.space ?? Array.from({ length: settings.spaces }, (_, i) => i + 1).find(n => !busy.some(a => a.space === n));
    if (!space || space > settings.spaces || busy.some(a => a.space === space)) throw new AppError("No hay espacio disponible en ese horario.", 409);
    if(input.items.some(i=>!serviceAllowed(session,i.productId)))throw new AppError("Servicio no disponible para este usuario.",403);
    const products = await tx.product.findMany({ where: { businessId, id: { in: input.items.map(i => i.productId) }, type: "SERVICE", active: true }, include: { promotionLinks: { include: { promotion: true } } } });
    const needed = new Map<string, number>();
    const lines: Prisma.AppointmentItemCreateManyInput[] = [];
    for (const item of input.items) {
      const product = products.find(p => p.id === item.productId);
      if (!product) throw new AppError("Uno de los servicios ya no está disponible.", 422);
      if(!id&&product.appointmentValuesRequired&&!item.bondLineId&&(item.price===undefined||!can(session,"appointments.duration.override")))throw new AppError("Completa el precio y la duración de este servicio con los permisos necesarios.",422);
      if(item.detail!==undefined&&(id||item.bondLineId||!product.appointmentValuesRequired||!can(session,"appointments.service.detail")))throw new AppError("No puedes especificar esta valoración.",403);
      if(item.price!==undefined&&(id||item.bondLineId||!can(session,"appointments.price.override"))) throw new AppError("No puedes modificar el precio de esta cita.",403);
      if (item.bondLineId) {
        const line = await tx.customerBondLine.findFirst({ where: { id: item.bondLineId, businessId, productId: product.id, bond: { customerId: customer.id, saleItem: { sale: { status: "COMPLETED" } } } } });
        if (!line) throw new AppError("El bono no pertenece al cliente, está anulado o no cubre el servicio.", 422);
        needed.set(line.id, (needed.get(line.id) ?? 0) + 1);
        const used = await tx.appointmentItem.count({ where: { businessId, bondLineId: line.id, appointmentId: { not: id ?? "" }, appointment: { status: { in: [...reservedStates, "COMPLETED"] } } } });
        if (used + needed.get(line.id)! > line.sessions) throw new AppError("El bono no tiene suficientes sesiones disponibles.", 409);
      }
      const pricing = getPromotionalPrice(Number(product.price), product.promotionLinks);
      // Keep the agreed price for an unchanged service selection; date changes explicitly reprice.
      const previous = old?.customerId === customer.id ? old.items.find(i => i.productId === product.id && i.bondLineId === item.bondLineId && (old.startsAt.getTime() === startsAt.getTime() || product.appointmentValuesRequired || i.promotionName === "Precio personalizado")) : null;
      lines.push({ businessId, appointmentId: "", productId: product.id, bondLineId: item.bondLineId, name: item.detail!==undefined?`${product.name}: ${item.detail}`:old?.items.find(i=>i.productId===product.id&&i.bondLineId===item.bondLineId)?.name??product.name, durationMinutes: item.durationMinutes, originalPrice: previous?.originalPrice ?? product.price, price: item.bondLineId ? 0 : item.price ?? previous?.price ?? pricing.price, promotionName: item.bondLineId ? "Sesión de bono" : item.price!==undefined?"Precio personalizado":previous ? previous.promotionName : pricing.promotion?.name ?? null });
    }
    const data = { customerId: customer.id, startsAt, endsAt, space, notes: input.notes, total: fromCents(lines.reduce((n, i) => n + toCents(Number(i.price)), 0)) };
    const saved = old ? await tx.appointment.update({ where: { id: old.id }, data: { ...data, version: { increment: 1 } } }) : await tx.appointment.create({ data: { ...data, businessId, createdById: session.userId, requestKey: input.requestKey } });
    if (old) await tx.appointmentItem.deleteMany({ where: { businessId, appointmentId: saved.id } });
    await tx.appointmentItem.createMany({ data: lines.map(i => ({ ...i, appointmentId: saved.id })) });
    if(input.items.some(i=>i.price!==undefined||i.detail!==undefined))await writeAudit(tx,{businessId,userId:session.userId,entity:"APPOINTMENT",entityId:saved.id,action:"PRICE_OVERRIDE",summary:"Fijó precios personalizados solo para esta cita",data:{items:lines.map(i=>({productId:i.productId,name:i.name,price:i.price,durationMinutes:i.durationMinutes}))}});
    await event(tx, session, saved.id, old ? "RESCHEDULED" : "CREATED");
    return serializeAppointment(await tx.appointment.findUniqueOrThrow({ where: { id: saved.id }, include: appointmentInclude }));
  };
  return transaction ? execute(transaction) : scheduleTransaction(execute);
}

export async function transitionAppointment(session: Session, id: string, status: string, version: number, itemId?: string, settlement?: Settlement) {
  return scheduleTransaction(async tx => {
    await lockSchedule(tx, session.businessId);
    await requireAppointmentsEnabled(session.businessId, tx);
    const a = await tx.appointment.findFirst({ where: { id, businessId: session.businessId } });
    if (!a) throw new AppError("Cita no encontrada.", 404);
    if (a.version !== version) throw new AppError("La cita cambió. Actualiza la agenda.", 409);
    if (!(itemId && a.status === "IN_PROGRESS" && status === "IN_PROGRESS") && !transitions[a.status]?.includes(status)) throw new AppError("Cambio de estado no permitido.", 409);
    const now = new Date();
    if (status === "NO_SHOW" && now < a.startsAt) throw new AppError("Solo puedes marcar ausencia después de la hora de la cita.", 422);
    if (["IN_PROGRESS", "PAUSED"].includes(a.status) && session.role !== "ADMIN" && a.professionalId !== session.userId) throw new AppError("Solo el profesional que atiende o un administrador puede controlar esta atención.", 403);
    const professionalId = a.professionalId ?? (status === "IN_PROGRESS" ? session.userId : null);
    if (status === "IN_PROGRESS") {
      const occupied = await tx.appointment.count({ where: { businessId: session.businessId, id: { not: id }, status: { in: ["IN_PROGRESS", "PAUSED"] }, OR: [{ professionalId }, { space: a.space }] } });
      if (occupied) throw new AppError("El profesional o el espacio ya tiene una atención en curso o pausada.", 409);
      const documents = await appointmentDocuments(tx, session.businessId, id);
      if (itemId) await startProcedure(tx, session, id, itemId);
      else {
        const eligible = a.status === "PAUSED" ? documents.items.filter(i => i.procedure && !i.procedure.completedAt) : documents.items;
        if (!eligible.length || eligible.some(i => !i.complete)) throw new AppError(consentAlert, 409, "CONSENT_REQUIRED");
        for (const item of eligible) await startProcedure(tx, session, id, item.id, false);
      }
    }
    const receipts = [];
    if (status === "COMPLETED") {
      const documents = await appointmentDocuments(tx, session.businessId, id);
      if (documents.items.some(i => !i.procedure)) throw new AppError("Inicia cada procedimiento con sus requisitos completos antes de finalizar la cita.", 409);
      const serviceSale = await billAppointment(tx, session, id);
      if (settlement) await settleAppointment(tx, session, id, settlement);
      const collected = new Map<string, number>();
      if (serviceSale) collected.set(serviceSale, 0);
      for (const line of settlement?.lines ?? []) {
        const saleId = line.key === 'services' ? serviceSale : line.key.slice('bond:'.length);
        if (saleId) collected.set(saleId, line.cents / 100);
      }
      for (const [saleId, amount] of collected) receipts.push(await readRegisterReceipt(tx, session.businessId, saleId, amount));
      await tx.procedureRecord.updateMany({ where: { businessId: session.businessId, appointmentId: id, completedAt: null }, data: { completedAt: now } });
    }
    await tx.appointment.update({ where: { id }, data: { status, professionalId, activeSeconds: effectiveSeconds(a.activeSeconds, a.activeSince, now), activeSince: status === "IN_PROGRESS" ? now : null, version: { increment: 1 } } });
    await event(tx, session, id, status);
    return {...serializeAppointment(await tx.appointment.findUniqueOrThrow({ where: { id }, include: appointmentInclude })), receipts};
  });
}

export async function archiveAppointment(session: Session, id: string, version: number, restore = false) {
  return scheduleTransaction(async tx => {
    await lockSchedule(tx, session.businessId);
    await requireAppointmentsEnabled(session.businessId, tx);
    const a = await tx.appointment.findFirst({where:{id,businessId:session.businessId}});
    if(!a) throw new AppError('Cita no encontrada.',404);
    if(a.version!==version) throw new AppError('La cita cambió. Actualiza la agenda.',409);
    if(restore ? a.status!=='ARCHIVED' : !['SCHEDULED','CANCELLED','NO_SHOW'].includes(a.status)) throw new AppError('Solo puedes archivar citas programadas, canceladas o sin asistencia.',422);
    // Restoration recovers the history without silently reserving a released space/session.
    await tx.appointment.update({where:{id},data:{status:restore?'CANCELLED':'ARCHIVED',version:{increment:1}}});
    await event(tx,session,id,restore?'RESTORED':'ARCHIVED');
    return serializeAppointment(await tx.appointment.findUniqueOrThrow({where:{id},include:appointmentInclude}));
  });
}

export async function customerBonds(businessId: string, customerId: string) {
  const bonds = await db.customerBond.findMany({ where: { businessId, customerId }, include: { saleItem: { include: { sale: { select: { id: true, status: true, number: true, total: true, payments: { select: { amount: true } } } } } }, lines: { include: { appointmentItems: { include: { appointment: { select: { id: true, status: true, startsAt: true } } } } } } }, orderBy: { createdAt: "desc" } });
  return bonds.map(b => ({ id: b.id, name: b.name, createdAt: b.createdAt, saleId: b.saleItem.sale.id, saleNumber: b.saleItem.sale.number, purchaseTotal: Number(b.saleItem.sale.total), paid: fromCents(b.saleItem.sale.payments.reduce((n,p)=>n+toCents(Number(p.amount)),0)), balance: fromCents(Math.max(0,toCents(Number(b.saleItem.sale.total))-b.saleItem.sale.payments.reduce((n,p)=>n+toCents(Number(p.amount)),0))), active: b.saleItem.sale.status === "COMPLETED", lines: b.lines.map(l => {
    const consumed = l.appointmentItems.filter(i => i.appointment.status === "COMPLETED").length;
    const reserved = l.appointmentItems.filter(i => reservedStates.includes(i.appointment.status)).length;
    return { id: l.id, productId: l.productId, name: l.name, sessions: l.sessions, consumed, reserved, available: b.saleItem.sale.status === "COMPLETED" ? l.sessions - consumed - reserved : 0 };
  }) }));
}
