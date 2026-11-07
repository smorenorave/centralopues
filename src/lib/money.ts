import { AppError } from "./app-error";

export type SaleCalculationItem = { quantity: number; unitPrice: number; discount?: number };

export function toCents(value: number) {
  if (!Number.isFinite(value)) throw new AppError("Valor monetario inválido");
  return Math.round((value + Number.EPSILON) * 100);
}

export function fromCents(value: number) {
  return value / 100;
}

export function calculateSale(items: SaleCalculationItem[], globalDiscount = 0) {
  if (!items.length) throw new AppError("Agrega al menos un producto o servicio");
  let subtotalCents = 0;
  let itemDiscountCents = 0;

  for (const item of items) {
    if (!Number.isFinite(item.quantity) || item.quantity <= 0) throw new AppError("La cantidad debe ser mayor que cero");
    const lineSubtotal = Math.round(toCents(item.unitPrice) * item.quantity);
    const discount = toCents(item.discount ?? 0);
    if (discount < 0 || discount > lineSubtotal) throw new AppError("El descuento de un producto no es válido");
    subtotalCents += lineSubtotal;
    itemDiscountCents += discount;
  }

  const globalDiscountCents = toCents(globalDiscount);
  if (globalDiscountCents < 0 || globalDiscountCents > subtotalCents - itemDiscountCents) {
    throw new AppError("El descuento general no es válido");
  }

  return {
    subtotal: fromCents(subtotalCents),
    itemDiscount: fromCents(itemDiscountCents),
    globalDiscount: fromCents(globalDiscountCents),
    total: fromCents(subtotalCents - itemDiscountCents - globalDiscountCents),
  };
}

export function formatMoney(value: number | string, currency = "COP") {
  return new Intl.NumberFormat(currency === "EUR" ? "es-ES" : "es-CO", { style: "currency", currency, maximumFractionDigits: currency === "EUR" ? 2 : 0 }).format(Number(value));
}
