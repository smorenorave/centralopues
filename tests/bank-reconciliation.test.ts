import test from "node:test";
import assert from "node:assert/strict";
import { splitIncome, statementRange, suggestPayments, reconciliationTotals, statementReviewSchema, type PaymentEvidence, type MovementEvidence } from "../src/lib/bank-core";
import { parseBankAmount, parseBankDate, parseBankFile } from "../src/lib/bank-parser";
import PDFDocument from "pdfkit";
import * as XLSX from "xlsx";
const payment: PaymentEvidence = { key: "p1", saleId: "s1", number: "V-001", date: "2026-01-10", reference: "REF-123", method: "TRANSFER", amount: 80000, remaining: 80000, matched: 0, source: "Cobro registrado", types: { PRODUCT: 80000, SERVICE: 0, UNKNOWN: 0 } };
const movement: MovementEvidence = { id: "b1", date: "2026-01-10", description: "Pago V-001", reference: "REF-123", amount: 80000, category: "UNIDENTIFIED", matchId: null, reason: null };
test("el período incluye ambos días completos en Bogotá y no el mes actual", () => {
  const range = statementRange("2026-01-01", "2026-03-30", "America/Bogota");
  assert.equal(range.gte.toISOString(), "2026-01-01T05:00:00.000Z");
  assert.equal(range.lt.toISOString(), "2026-03-31T05:00:00.000Z");
});
test("el fin exclusivo respeta cambio de horario en Nueva York", () => {
  const range = statementRange("2026-03-08", "2026-03-08", "America/New_York");
  assert.equal(range.lt.getTime() - range.gte.getTime(), 23 * 60 * 60 * 1000);
});
test("importes colombianos, americanos, negativos y centavos", () => {
  for (const [raw, expected] of [["$1.250.000,50", 1250000.5], ["1,250,000.50", 1250000.5], ["(12.345,67)", -12345.67], ["10.000", 10000], ["0,25", .25], ["-80.00", -80]] as const) assert.equal(parseBankAmount(raw), expected);
  assert.equal(parseBankAmount("inexistente"), null);
});
test("fechas inválidas no se normalizan silenciosamente", () => {
  assert.equal(parseBankDate("31/02/2026"), null);
  assert.equal(parseBankDate("30/03/2026"), "2026-03-30");
});
test("una aproximación nunca confirma ni reutiliza un movimiento", () => {
  assert.equal(suggestPayments(movement, [payment]).length, 1);
  assert.equal(movement.matchId, null);
  assert.deepEqual(suggestPayments({ ...movement, matchId: "match" }, [payment]), []);
  assert.deepEqual(suggestPayments(movement, [{ ...payment, remaining: 0 }]), []);
  assert.deepEqual(suggestPayments({ ...movement, amount: -80000 }, [payment]), []);
});
test("solo ingresos verificados como ventas afectan la diferencia", () => {
  const totals = reconciliationTotals([payment], [{ ...movement, amount: 79000, category: "SALE" }, { ...movement, id: "b2", amount: 20000, category: "LOAN", reason: "Préstamo" }, { ...movement, id: "b3", amount: -1000, category: "FEE", reason: "Comisión" }, { ...movement, id: "b4", amount: 3000 }]);
  assert.equal(totals.difference, -1000); assert.equal(totals.missing, 1000); assert.equal(totals.bankSales, 79000); assert.equal(totals.unclassifiedIncome, 3000); assert.equal(totals.commissions, -1000);
});
test("la revisión exige período válido y justificación de exclusiones", () => {
  const review = { version: 1, bank: "Banco demo", accountLast4: "1234", periodStart: "2026-01-01", periodEnd: "2026-01-31", openingBalance: null, closingBalance: null, notes: "", methods: ["TRANSFER"], movements: [movement] };
  assert.equal(statementReviewSchema.safeParse(review).success, true);
  assert.equal(statementReviewSchema.safeParse({ ...review, periodEnd: "2025-01-01" }).success, false);
  assert.equal(statementReviewSchema.safeParse({ ...review, movements: [{ ...movement, category: "LOAN" }] }).success, false);
  assert.equal(statementReviewSchema.safeParse({ ...review, movements: [{ ...movement, date: "2026-02-01" }] }).success, false);
});
test("CSV toma el período declarado, preserva filas e interpreta créditos/débitos", async () => {
  const csv = "Banco;Banco Demo\nCuenta;99991234\nFecha inicial;01/01/2026\nFecha final;30/03/2026\nSaldo inicial;0\nSaldo final;79000\nFecha;Descripción;Ingresos;Egresos;Referencia\n10/01/2026;Pago V-001;80000;;REF-123\n11/01/2026;Comisión;;1000;COM-1\n";
  const parsed = await parseBankFile(Buffer.from(csv), ".csv");
  assert.equal(parsed.periodStart, "2026-01-01"); assert.equal(parsed.periodEnd, "2026-03-30"); assert.equal(parsed.accountLast4, "1234");
  assert.deepEqual(parsed.movements.map((m) => m.amount), [80000, -1000]);
  assert.equal(parsed.movements[0].category, "UNIDENTIFIED"); assert.ok(parsed.movements[0].originalJson.includes("REF-123"));
});
test("los archivos Excel modernos e históricos conservan fechas y centavos", async () => {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([["Banco", "Banco Demo"], ["Cuenta", "12345678"], ["Fecha inicial", "01/01/2026"], ["Fecha final", "31/01/2026"], ["Fecha", "Concepto", "Valor", "Referencia"], ["10/01/2026", "Pago demo", 12345.67, "REF-1"], ["11/01/2026", "Comisión", -345.67, "REF-2"]]), "Extracto");
  for (const [bookType, extension] of [["xlsx", ".xlsx"], ["biff8", ".xls"]] as const) {
    const parsed = await parseBankFile(XLSX.write(book, { type: "buffer", bookType }), extension);
    assert.equal(parsed.periodEnd, "2026-01-31"); assert.deepEqual(parsed.movements.map((m) => m.amount), [12345.67, -345.67]);
  }
});
test("el PDF con texto produce filas revisables y nunca clasifica por su cuenta", async () => {
  const bytes = await new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument(); const chunks: Buffer[] = [];
    doc.on("data", (chunk) => chunks.push(chunk)); doc.on("end", () => resolve(Buffer.concat(chunks))); doc.on("error", reject);
    doc.fontSize(12).text("Bancolombia\nCuenta 12345678\nPeriodo 01/01/2026 al 31/01/2026\n10/01/2026 Pago demo 12000\n11/01/2026 Comision -1000"); doc.end();
  });
  const parsed = await parseBankFile(bytes, ".pdf");
  assert.equal(parsed.periodStart, "2026-01-01"); assert.equal(parsed.periodEnd, "2026-01-31");
  assert.equal(parsed.movements.length, 2); assert.equal(parsed.movements[1].amount, -1000); assert.equal(parsed.movements[0].category, "UNIDENTIFIED");
});

test("el reparto por categoría conserva los centavos sin saldos negativos", () => {
  for (let cents = 1; cents < 1000; cents++) {
    const parts = splitIncome(cents, { PRODUCT: 1, SERVICE: 1, UNKNOWN: 0 });
    assert.equal(parts.PRODUCT + parts.SERVICE + parts.UNKNOWN, cents);
    assert.equal(parts.UNKNOWN, 0);
  }
  assert.deepEqual(splitIncome(3, { PRODUCT: 0, SERVICE: 0, UNKNOWN: 0 }), { PRODUCT: 0, SERVICE: 0, UNKNOWN: 3 });
});
