import type { Prisma } from '@/generated/prisma-client';
import { z } from 'zod';
import { toCents, fromCents } from './money';
import { AppError } from './errors';
import { writeAudit } from './audit';
import type { Session } from './session-token';

export const settlementSchema = z.object({
  method: z.enum(['CASH','CARD','TRANSFER','OTHER']),
  lines: z.array(z.object({
    key: z.string().min(1),
    cents: z.number().int().positive().safe(),
    expectedBalance: z.number().int().positive().safe()
  })).min(1).max(21)
});
export type Settlement = z.infer<typeof settlementSchema>;
export type Charge = { key:string; saleId:string|null; label:string; balance:number; suggested:number; kind:'service'|'bond' };
const saleDetails = { payments:true, _count:{select:{items:true}} } as const;
function balance(sale:{status:string;paymentMethod:string;total:unknown;payments:{amount:unknown}[]}) {
  if(sale.status!=='COMPLETED'||sale.paymentMethod!=='CREDIT')return 0;
  return Math.max(0,toCents(Number(sale.total))-sale.payments.reduce((sum,p)=>sum+toCents(Number(p.amount)),0));
}

export async function appointmentCharges(tx:Prisma.TransactionClient,businessId:string,id:string) {
  const appointment=await tx.appointment.findFirst({
    where:{businessId,id},
    include:{sale:{include:saleDetails},items:{include:{bondLine:{include:{bond:{include:{
      saleItem:{include:{sale:{include:saleDetails}}},
      lines:{include:{_count:{select:{appointmentItems:{where:{appointment:{status:'COMPLETED'}}}}}}}
    }}}}}}}
  });
  if(!appointment)throw new AppError('Cita no encontrada.',404);
  const charges=new Map<string,Charge>();
  const services=appointment.items.filter(item=>!item.bondLineId);
  if(services.length){
    const due=appointment.sale?balance(appointment.sale):toCents(Number(appointment.total));
    charges.set('services',{key:'services',kind:'service',label:services.map(s=>s.name).join(' + '),saleId:appointment.saleId,balance:due,suggested:due});
  }
  for(const item of appointment.items){
    const bond=item.bondLine?.bond;
    if(!bond)continue;
    const sale=bond.saleItem.sale;
    const key='bond:'+sale.id;
    if(charges.has(key))continue;
    const due=balance(sale);
    let suggested=0;
    // Only apportion when the purchase unambiguously covers one uniform pack.
    if(due && sale._count.items===1 && bond.lines.length===1){
      const line=bond.lines[0];
      const sessionsNow=appointment.items.filter(i=>i.bondLineId===line.id).length;
      const total=toCents(Number(sale.total));
      const earned=Math.round(total*Math.min(line.sessions,line._count.appointmentItems+sessionsNow)/line.sessions);
      const sessionShare=Math.ceil(total*sessionsNow/line.sessions);
      suggested=Math.min(due,sessionShare,Math.max(0,earned-(total-due)));
    }
    charges.set(key,{key,kind:'bond',saleId:sale.id,label:bond.name+' · '+sale.number,balance:due,suggested});
  }
  return [...charges.values()];
}

// Called after billing, inside the same locked transaction as completion.
export async function settleAppointment(tx:Prisma.TransactionClient,session:Session,id:string,input:Settlement){
  if(session.role!=='ADMIN')throw new AppError('Solo administración puede registrar cobros.',403);
  const charges=await appointmentCharges(tx,session.businessId,id);
  const seen=new Set<string>();
  for(const line of input.lines){
    const charge=charges.find(c=>c.key===line.key);
    if(seen.has(line.key)||!charge?.saleId||charge.balance!==line.expectedBalance||line.cents>charge.balance)
      throw new AppError('El saldo ha cambiado o el importe supera el pendiente. Vuelve a abrir el cierre para revisar los importes.',409);
    seen.add(line.key);
    const amount=fromCents(line.cents);
    const paidAt=new Date();
    await tx.salePayment.create({data:{saleId:charge.saleId,businessId:session.businessId,userId:session.userId,amount,paymentMethod:input.method,paidAt,reference:'Cita '+id}});
    await writeAudit(tx,{businessId:session.businessId,userId:session.userId,entity:'SALE',entityId:charge.saleId,action:'PAYMENT',summary:'Cobro al finalizar la cita',data:{appointmentId:id,kind:charge.kind,amount,paymentMethod:input.method,paidAt:paidAt.toISOString()}});
  }
}
