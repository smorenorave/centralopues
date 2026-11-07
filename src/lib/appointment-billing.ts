import type { Prisma } from '@/generated/prisma-client';
import type { Session } from './session-token';
import { AppError } from './errors';
import { createSale } from './sale-create';
import { toCents } from './money';
import { writeAudit } from './audit';

// Caller holds the business lock. A unique sale relation and deterministic key
// make completion and advance billing safe under retries and concurrent requests.
export async function billAppointment(tx: Prisma.TransactionClient, session: Session, id: string, existingSaleId?: string) {
  const a = await tx.appointment.findFirst({where:{id,businessId:session.businessId},include:{items:true,sale:true}});
  if (!a) throw new AppError('Cita no encontrada.',404);
  if (a.saleId) {
    if(a.sale?.status !== 'COMPLETED') throw new AppError('La venta asociada está anulada. Revisa la facturación antes de continuar.',409);
    return a.saleId;
  }
  const items=a.items.filter(i=>!i.bondLineId);
  if (!items.length) return null;
  let saleId=existingSaleId;
  if(saleId) {
    const sale=await tx.sale.findFirst({where:{id:saleId,businessId:session.businessId,customerId:a.customerId,status:'COMPLETED'},include:{items:true,appointment:true}});
    if(!sale || sale.appointment || toCents(Number(sale.total))!==toCents(Number(a.total)) || Number(sale.discount)!==0) throw new AppError('La venta no corresponde al cliente, importe o ya está asociada a otra cita.',409);
    const expected=new Map<string,number>();
    for(const i of items){const key=`${i.productId}:${toCents(Number(i.price))}`;expected.set(key,(expected.get(key)??0)+1);}
    for(const i of sale.items){const key=`${i.productId}:${toCents(Number(i.unitPrice))}`;if(i.comboId || i.variantId || Number(i.discount)!==0 || !expected.has(key)) throw new AppError('Los servicios de la venta no coinciden con la cita.',422);expected.set(key,expected.get(key)!-Number(i.quantity));}
    if([...expected.values()].some(n=>n!==0)) throw new AppError('Las cantidades de la venta no coinciden con la cita.',422);
  } else {
    saleId=await createSale(session,{customerId:a.customerId,paymentMethod:'CREDIT',notes:`Servicios de la cita ${a.id}. Los pagos se registran por separado.`,items:items.map(i=>({productId:i.productId,quantity:1,unitPrice:Number(i.price)}))},`appointment:${a.id}`,tx,true);
  }
  await tx.appointment.update({where:{id:a.id},data:{saleId,version:{increment:1}}});
  await writeAudit(tx,{businessId:session.businessId,userId:session.userId,entity:'APPOINTMENT',entityId:a.id,action:'SALE_LINKED',summary:'Venta de servicios asociada a la cita',data:{saleId}});
  return saleId;
}
