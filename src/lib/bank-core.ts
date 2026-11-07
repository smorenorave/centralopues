import { z } from "zod";
import { zonedDateToUtc } from "./dates";
import { AppError } from "./app-error";
import { toCents, fromCents } from "./money";

export const bankCategories = { UNIDENTIFIED: "Sin identificar", SALE: "Ingreso por ventas", FEE: "Comisión", REFUND: "Devolución", OWN_TRANSFER: "Transferencia propia", LOAN: "Préstamo", CAPITAL: "Aporte", OTHER: "Otro movimiento" };
export const bankStatuses = { MATCHED: "Conciliado", POSSIBLE: "Posible coincidencia", PENDING: "Pendiente en banco", UNIDENTIFIED: "Ingreso sin identificar", DIFFERENCE: "Diferencia de valor", EXCLUDED: "Excluido justificadamente" };
export const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, "Fecha inválida");
const amountSchema = z.number().finite().min(-999999999999).max(999999999999).refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < .01, "Usa máximo dos decimales");
export const movementSchema = z.object({ id: z.string().optional(), date: dateSchema, description: z.string().trim().min(1).max(500), reference: z.string().trim().max(120).nullable(), amount: amountSchema.refine((v) => v !== 0, "El movimiento no puede ser cero"), category: z.enum(["UNIDENTIFIED", "SALE", "FEE", "REFUND", "OWN_TRANSFER", "LOAN", "CAPITAL", "OTHER"]), reason: z.string().trim().max(2000).nullable() });
export const statementReviewSchema = z.object({ version: z.number().int(), bank: z.string().trim().min(1).max(120), accountLast4: z.string().regex(/^\d{4}$/), periodStart: dateSchema, periodEnd: dateSchema, openingBalance: amountSchema.nullable(), closingBalance: amountSchema.nullable(), notes: z.string().trim().max(4000), methods: z.array(z.enum(["TRANSFER", "CARD", "OTHER"])).min(1), movements: z.array(movementSchema).min(1).max(5000) }).superRefine((value, ctx) => {
  if (value.periodEnd < value.periodStart) ctx.addIssue({ code: "custom", path: ["periodEnd"], message: "El fin debe ser posterior al inicio" });
  value.movements.forEach((m, index) => {
    if (m.date < value.periodStart || m.date > value.periodEnd) ctx.addIssue({ code: "custom", path: ["movements", index, "date"], message: "Movimiento fuera del período" });
    if (!["UNIDENTIFIED", "SALE"].includes(m.category) && !m.reason) ctx.addIssue({ code: "custom", path: ["movements", index, "reason"], message: "Explica por qué se excluye o clasifica este movimiento" });
    if (m.category === "SALE" && m.amount < 0) ctx.addIssue({ code: "custom", path: ["movements", index, "category"], message: "Una salida no es un ingreso por ventas" });
  });
});
export function statementRange(start: string, end: string, timezone: string) {
  dateSchema.parse(start); dateSchema.parse(end);
  if (end < start) throw new AppError("Período inválido", 422);
  const [year, month, day] = start.split("-").map(Number);
  const [ey, em, ed] = end.split("-").map(Number);
  return { gte: zonedDateToUtc(year, month, day, timezone), lt: zonedDateToUtc(ey, em, ed + 1, timezone) };
}
export function dateKey(date: Date, timezone: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}
export type PaymentEvidence = { key: string; saleId: string; number: string; date: string; reference: string | null; method: string; amount: number; remaining: number; matched: number; source: string; types: { PRODUCT: number; SERVICE: number; UNKNOWN: number } };
export type MovementEvidence = { id: string; date: string; description: string; reference: string | null; amount: number; category: string; reason: string | null; matchId: string | null };
// Largest remainder allocation keeps every cent and never produces negative unknown income.
export function splitIncome(cents: number, weights: { PRODUCT: number; SERVICE: number; UNKNOWN: number }) {
  const types = ["PRODUCT", "SERVICE", "UNKNOWN"] as const;
  const total = types.reduce((sum, type) => sum + weights[type], 0);
  if (!total) return { PRODUCT: 0, SERVICE: 0, UNKNOWN: cents };
  const shares = types.map((type) => ({ type, exact: cents * weights[type] / total }));
  const result = { PRODUCT: 0, SERVICE: 0, UNKNOWN: 0 };
  shares.forEach(({ type, exact }) => { result[type] = Math.floor(exact); });
  let remaining = cents - types.reduce((sum, type) => sum + result[type], 0);
  shares.sort((a, b) => (b.exact - Math.floor(b.exact)) - (a.exact - Math.floor(a.exact)));
  for (const { type } of shares) { if (remaining-- > 0) result[type]++; }
  return result;
}
export function suggestPayments(movement: MovementEvidence, payments: PaymentEvidence[]) {
  if (movement.amount <= 0 || movement.matchId || !["UNIDENTIFIED", "SALE"].includes(movement.category)) return [];
  const reference = `${movement.reference ?? ""} ${movement.description}`.toLowerCase();
  return payments.filter((p) => p.remaining > 0).map((payment) => {
    const days = Math.abs(new Date(movement.date).getTime() - new Date(payment.date).getTime()) / 86_400_000;
    const exact = toCents(movement.amount) === toCents(payment.remaining);
    const identified = reference.includes(payment.number.toLowerCase()) || (!!payment.reference && payment.reference.length >= 4 && reference.includes(payment.reference.toLowerCase()));
    return { key: payment.key, number: payment.number, amount: payment.remaining, date: payment.date, score: (identified ? 100 : 0) + (exact ? 40 : 0) + (days <= 3 ? 10 : 0), explanation: identified ? "Referencia o número de venta" : "Mismo valor y fecha cercana" };
  }).filter((candidate) => candidate.score >= 100 || candidate.score >= 50).sort((a, b) => b.score - a.score).slice(0, 8);
}
export function reconciliationTotals(payments: PaymentEvidence[], movements: (MovementEvidence & { status?: string })[]) {
  const sum = (values: number[]) => fromCents(values.reduce((total, value) => total + toCents(value), 0));
  const expected = sum(payments.map((p) => p.amount));
  const bankSales = sum(movements.filter((m) => m.category === "SALE" && m.amount > 0).map((m) => m.amount));
  const difference = fromCents(toCents(bankSales) - toCents(expected));
  return { expected, bankSales, difference, missing: Math.max(0, -difference), surplus: Math.max(0, difference), matchedAmount: sum(payments.map((p) => p.matched)), pendingAmount: sum(payments.map((p) => p.remaining)), matchedMovements: movements.filter((m) => m.matchId && m.status !== "DIFFERENCE").length, pendingMovements: movements.filter((m) => (!m.matchId || m.status === "DIFFERENCE") && ["SALE", "UNIDENTIFIED"].includes(m.category)).length, percent: expected ? Math.round(sum(payments.map((p) => p.matched)) / expected * 10000) / 100 : 0, unclassifiedIncome: sum(movements.filter((m) => m.category === "UNIDENTIFIED" && m.amount > 0).map((m) => m.amount)), commissions: sum(movements.filter((m) => m.category === "FEE").map((m) => m.amount)), refunds: sum(movements.filter((m) => m.category === "REFUND").map((m) => m.amount)), netBankMovement: sum(movements.map((m) => m.amount)) };
}
