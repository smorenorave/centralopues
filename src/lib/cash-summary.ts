import type {Prisma} from '@/generated/prisma-client';
import {paymentEvidence} from './bank-reconciliation';
import {fromCents,toCents} from './money';
import {splitIncome} from './bank-core';
export async function cashSummary(tx:Prisma.TransactionClient,businessId:string,date:string,timezone:string){
 const evidence=await paymentEvidence(tx,businessId,date,date,['CASH','CARD','TRANSFER','OTHER'],timezone);
 const sales=await tx.sale.findMany({where:{businessId,id:{in:evidence.payments.map(p=>p.saleId)}},include:{appointment:{select:{id:true}},items:{include:{customerBond:{select:{id:true}}}}}});
 const methods:{[key:string]:number}={CASH:0,CARD:0,TRANSFER:0,OTHER:0};
 const categories={services:0,bonds:0,other:0};
 const rows=evidence.payments.map(p=>{const sale=sales.find(s=>s.id===p.saleId)!;const weights={PRODUCT:0,SERVICE:0,UNKNOWN:0};for(const i of sale.items)weights[i.customerBond?'UNKNOWN':i.itemType==='SERVICE'?'SERVICE':'PRODUCT']+=toCents(Number(i.lineTotal));const parts=splitIncome(toCents(p.amount),weights);categories.services+=parts.SERVICE;categories.bonds+=parts.UNKNOWN;categories.other+=parts.PRODUCT;methods[p.method]=(methods[p.method]??0)+toCents(p.amount);return {...p,appointmentId:sale.appointment?.id??null};});
 return {date,collected:evidence.collected,invoiced:evidence.invoiced,unpaid:fromCents(evidence.credits.reduce((n,c)=>n+toCents(c.unpaid),0)),methods:Object.fromEntries(Object.entries(methods).map(([k,v])=>[k,fromCents(v)])),categories:Object.fromEntries(Object.entries(categories).map(([k,v])=>[k,fromCents(v)])),payments:rows};
}
