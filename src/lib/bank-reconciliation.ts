import type { Prisma, PrismaClient } from "@/generated/prisma-client";
import { db } from "./db";
import { requireSession } from "./auth";
import { AppError } from "./errors";
import { dateKey, reconciliationTotals, statementRange, suggestPayments, bankStatuses, type PaymentEvidence, splitIncome } from "./bank-core";
import { toCents, fromCents } from "./money";

type Client = PrismaClient | Prisma.TransactionClient;
export async function requireBankAdmin() {
  const session = await requireSession();
  if (session.role !== "ADMIN") throw new AppError("Solo los administradores pueden acceder a extractos y conciliaciones.", 403, "FORBIDDEN");
  return session;
}
export async function lockBankBusiness(tx: Prisma.TransactionClient, businessId: string) {
  await tx.$queryRaw`SELECT id FROM Business WHERE id = ${businessId} FOR UPDATE`;
}
export async function getStatement(client: Client, businessId: string, id: string) {
  const statement = await client.bankStatement.findFirst({ where: { id, businessId }, include: { movements: { orderBy: [{ date: "asc" }, { rowIndex: "asc" }] }, matches: { where: { status: "CONFIRMED" } }, runs: { orderBy: { createdAt: "desc" } } } });
  if (!statement) throw new AppError("Extracto no encontrado.", 404, "NOT_FOUND");
  return statement;
}
export type PaymentAllocation = PaymentEvidence & { allocated: number };
export async function paymentEvidence(client: Client, businessId: string, start: string, end: string, methods: string[], timezone: string) {
  const range = statementRange(start, end, timezone);
  const sales = await client.sale.findMany({ where: { businessId, status: "COMPLETED", OR: [{ soldAt: range }, { payments: { some: { paidAt: range } } }] }, include: { payments: true, items: { include: { product: { select: { type: true } }, comboComponents: { include: { product: { select: { type: true } } } } } } } });
  const matches = await client.bankMatch.findMany({ where: { businessId, status: "CONFIRMED" }, select: { id: true, paymentsJson: true, statementId: true } });
  const allocated = new Map<string, number>();
  for (const match of matches) {
    for (const payment of JSON.parse(match.paymentsJson) as PaymentAllocation[]) allocated.set(payment.key, (allocated.get(payment.key) ?? 0) + toCents(payment.allocated));
  }
  const payments: PaymentEvidence[] = [];
  let invoicedCents = 0, collectedCents = 0;
  const credits: { id: string; number: string; total: number; unpaid: number }[] = [];
  for (const sale of sales) {
    if (sale.soldAt >= range.gte && sale.soldAt < range.lt) invoicedCents += toCents(Number(sale.total));
    const rawTypes = { PRODUCT: 0, SERVICE: 0, UNKNOWN: 0 };
    for (const item of sale.items) {
      const type = item.itemType ?? item.product?.type;
      if (type === "PRODUCT" || type === "SERVICE") rawTypes[type] += toCents(Number(item.lineTotal));
      else if (item.comboComponents.length && item.comboComponents.every((component) => component.product?.type === "PRODUCT")) rawTypes.PRODUCT += toCents(Number(item.lineTotal));
      else if (item.comboComponents.length && item.comboComponents.every((component) => component.product?.type === "SERVICE")) rawTypes.SERVICE += toCents(Number(item.lineTotal));
      else rawTypes.UNKNOWN += toCents(Number(item.lineTotal));
    }
    const records = sale.payments.length ? sale.payments.map((p) => ({ key: p.id, amount: Number(p.amount), date: p.paidAt, method: p.paymentMethod, reference: p.reference, source: "Cobro registrado" }))
      : sale.paymentMethod !== "CREDIT" ? [{ key: `sale:${sale.id}`, amount: Number(sale.total), date: sale.soldAt, method: sale.paymentMethod, reference: sale.number, source: "Venta histórica cobrada según su medio de pago" }] : [];
    if (sale.paymentMethod === "CREDIT") credits.push({ id: sale.id, number: sale.number, total: Number(sale.total), unpaid: fromCents(toCents(Number(sale.total)) - records.reduce((sum, p) => sum + toCents(p.amount), 0)) });
    for (const record of records) {
      if (record.date < range.gte || record.date >= range.lt) continue;
      collectedCents += toCents(record.amount);
      if (!methods.includes(record.method)) continue;
      const cents = toCents(record.amount), matched = allocated.get(record.key) ?? 0;
      const parts = splitIncome(cents, rawTypes);
      payments.push({ key: record.key, saleId: sale.id, number: sale.number, date: dateKey(record.date, timezone), reference: record.reference, method: record.method, amount: record.amount, remaining: fromCents(Math.max(0, cents - matched)), matched: fromCents(matched), source: record.source, types: { PRODUCT: fromCents(parts.PRODUCT), SERVICE: fromCents(parts.SERVICE), UNKNOWN: fromCents(parts.UNKNOWN) } });
    }
  }
  return { payments, credits, invoiced: fromCents(invoicedCents), collected: fromCents(collectedCents) };
}
export async function buildBankReport(businessId: string, statementId: string, client: Client = db) {
  const statement = await getStatement(client, businessId, statementId);
  const business = await client.business.findUniqueOrThrow({ where: { id: businessId }, select: { name: true, currency: true, timezone: true, businessMode: true } });
  const methods = JSON.parse(statement.methodsJson) as string[];
  const evidence = await paymentEvidence(client, businessId, statement.periodStart, statement.periodEnd, methods, business.timezone);
  const validKeys = new Set(evidence.payments.map((payment) => payment.key));
  const invalidMatches = new Set(statement.matches.filter((match) => (JSON.parse(match.paymentsJson) as PaymentAllocation[]).some((payment) => !validKeys.has(payment.key))).map((match) => match.id));
  const movements = statement.movements.map((m) => {
    const match = statement.matches.find((g) => g.id === m.matchId);
    const row = { ...m, amount: Number(m.amount) };
    const suggestions = suggestPayments(row, evidence.payments);
    const status: keyof typeof bankStatuses = match ? !invalidMatches.has(match.id) && toCents(Number(match.bankAmount)) === toCents(Number(match.paymentAmount)) ? "MATCHED" : "DIFFERENCE"
      : !["SALE", "UNIDENTIFIED"].includes(m.category) ? "EXCLUDED" : suggestions.length ? "POSSIBLE" : "UNIDENTIFIED";
    return { ...row, status, suggestions };
  });
  const baseTotals = reconciliationTotals(evidence.payments, movements);
  const confirmedCents = statement.matches.reduce((sum, match) => !invalidMatches.has(match.id) && toCents(Number(match.bankAmount)) === toCents(Number(match.paymentAmount)) ? sum + toCents(Number(match.paymentAmount)) : sum, 0);
  const totals = { ...baseTotals, matchedAmount: fromCents(confirmedCents), pendingAmount: fromCents(Math.max(0, toCents(baseTotals.expected) - confirmedCents)), percent: baseTotals.expected ? Math.round(confirmedCents / toCents(baseTotals.expected) * 10000) / 100 : 0 };
  const daily = new Map<string, { date: string; system: number; bank: number }>();
  const bucket = (date: string) => { if (!daily.has(date)) daily.set(date, { date, system: 0, bank: 0 }); return daily.get(date)!; };
  evidence.payments.forEach((p) => { const item = bucket(p.date); item.system = fromCents(toCents(item.system) + toCents(p.amount)); });
  movements.filter((m) => m.category === "SALE" && m.amount > 0).forEach((m) => { const item = bucket(m.date); item.bank = fromCents(toCents(item.bank) + toCents(m.amount)); });
  const bankTypes = { PRODUCT: 0, SERVICE: 0, UNKNOWN: 0 };
  for (const match of statement.matches) {
    const allocations = JSON.parse(match.paymentsJson) as PaymentAllocation[];
    const weights = { PRODUCT: 0, SERVICE: 0, UNKNOWN: 0 };
    for (const payment of allocations) for (const type of ["PRODUCT", "SERVICE", "UNKNOWN"] as const) {
      weights[type] += payment.amount ? toCents(payment.allocated) * payment.types[type] / payment.amount : 0;
    }
    const parts = splitIncome(toCents(Number(match.bankAmount)), weights);
    for (const type of ["PRODUCT", "SERVICE", "UNKNOWN"] as const) bankTypes[type] += parts[type];
  }
  const categories = (["PRODUCT", "SERVICE", "UNKNOWN"] as const).map((type) => {
    const expected = fromCents(evidence.payments.reduce((sum, p) => sum + toCents(p.types[type]), 0));
    return { type, expected, bank: fromCents(bankTypes[type]), difference: fromCents(bankTypes[type] - toCents(expected)) };
  });
  const balanceDifference = statement.openingBalance != null && statement.closingBalance != null ? fromCents(toCents(Number(statement.closingBalance)) - toCents(Number(statement.openingBalance)) - toCents(totals.netBankMovement)) : null;
  const matches = statement.matches.map((m) => ({ ...m, bankAmount: Number(m.bankAmount), paymentAmount: Number(m.paymentAmount), payments: JSON.parse(m.paymentsJson) as PaymentAllocation[], paymentsJson: undefined }));
  return { statement: { ...statement, originalPath: undefined, movements: undefined, matches: undefined, runs: undefined, openingBalance: statement.openingBalance == null ? null : Number(statement.openingBalance), closingBalance: statement.closingBalance == null ? null : Number(statement.closingBalance), warnings: [...JSON.parse(statement.warningsJson) as string[], ...(invalidMatches.size ? ["Hay relaciones cuyo cobro ya no está vigente, por ejemplo una venta anulada. Desvincula y revisa esas diferencias; las versiones anteriores conservan la evidencia original."] : [])], methods }, business, movements, payments: evidence.payments, credits: evidence.credits.filter((c) => c.unpaid > 0), matches, totals: { ...totals, invoiced: evidence.invoiced, collected: evidence.collected, balanceDifference }, daily: [...daily.values()].sort((a, b) => a.date.localeCompare(b.date)), categories, runs: statement.runs.map((run) => ({ id: run.id, createdAt: run.createdAt })), generatedAt: new Date().toISOString() };
}
export type BankReport = Awaited<ReturnType<typeof buildBankReport>>;
