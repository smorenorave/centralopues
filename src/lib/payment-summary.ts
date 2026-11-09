import { fromCents, toCents } from './money';
export function paymentSummary(sale: {status:string;total:number;payments?:{amount:number|string}[]}) {
  const paid = fromCents((sale.payments??[]).reduce((n,p)=>n+toCents(Number(p.amount)),0));
  const balance = fromCents(Math.max(0,toCents(sale.total)-toCents(paid)));
  return {paid,balance,label:sale.status==='VOIDED'?'Anulada':balance===0?'Pagada':paid>0?'Abono parcial':'Pendiente de pago'};
}
