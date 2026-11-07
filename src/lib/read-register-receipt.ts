import type { Prisma } from '@/generated/prisma-client';
import { receiptFromSale } from './register-receipt';

export async function readRegisterReceipt(tx: Prisma.TransactionClient, businessId: string, id: string, collected: number) {
  const sale = await tx.sale.findFirstOrThrow({
    where: {businessId, id},
    select: {id: true, number: true, total: true, payments: {select: {amount: true}}}
  });
  return receiptFromSale({...sale, total: Number(sale.total), payments: sale.payments.map(p => ({amount: Number(p.amount)}))}, collected);
}
