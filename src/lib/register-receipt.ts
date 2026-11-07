export type RegisterReceipt = {
  saleId: string;
  number: string;
  collected: number;
  pending: number;
};

export type ReceiptSale = {
  id: string;
  number: string;
  total: number | string;
  soldAt?: string;
  payments: {amount: number | string; paidAt?: string}[];
};

export function receiptFromSale(sale: ReceiptSale, collected?: number): RegisterReceipt {
  const paidCents = sale.payments.reduce((sum, payment) => sum + Math.round(Number(payment.amount) * 100), 0);
  return {
    saleId: sale.id,
    number: sale.number,
    collected: collected ?? sale.payments.filter(p => p.paidAt === sale.soldAt).reduce((sum, p) => sum + Math.round(Number(p.amount) * 100), 0) / 100,
    pending: Math.max(0, Math.round(Number(sale.total) * 100) - paidCents) / 100
  };
}

export function notifyRegister(title: string, receipts: RegisterReceipt[]) {
  if (receipts.length) window.dispatchEvent(new CustomEvent('register-confirmed', {detail: {title, receipts}}));
}
