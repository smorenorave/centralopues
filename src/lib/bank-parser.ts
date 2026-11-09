import * as XLSX from "xlsx";
import { AppError } from "./app-error";
import { dateSchema, type MovementEvidence } from "./bank-core";
import { fromCents, toCents } from "./money";

export function parseBankAmount(input: unknown): number | null {
  if (typeof input === "number") return Number.isFinite(input) ? fromCents(toCents(input)) : null;
  let text = String(input ?? "").trim().replace(/[$€\s]|COP|USD|EUR/gi, "");
  if (!text) return null;
  const negative = /^\(.*\)$/.test(text) || text.endsWith("-");
  text = text.replace(/[()]/g, "").replace(/-$/, "");
  if (!/^-?[\d.,]+$/.test(text)) return null;
  const lastComma = text.lastIndexOf(","), lastDot = text.lastIndexOf(".");
  if (lastComma >= 0 && lastDot >= 0) {
    const decimal = lastComma > lastDot ? "," : ".";
    text = text.replace(decimal === "," ? /\./g : /,/g, "").replace(",", ".");
  } else if (lastComma >= 0) text = /,\d{1,2}$/.test(text) ? text.replace(",", ".") : text.replace(/,/g, "");
  else if (lastDot >= 0 && /^-?\d{1,3}(\.\d{3})+$/.test(text)) text = text.replace(/\./g, "");
  const value = Number(text);
  return Number.isFinite(value) && Math.abs(value) <= 999999999999 ? fromCents(toCents(negative ? -Math.abs(value) : value)) : null;
}
export function parseBankDate(input: unknown): string | null {
  if (input instanceof Date && Number.isFinite(input.getTime())) return input.toISOString().slice(0, 10);
  if (typeof input === "number" && input > 20000 && input < 100000) {
    const date = XLSX.SSF.parse_date_code(input); return `${date.y}-${String(date.m).padStart(2, "0")}-${String(date.d).padStart(2, "0")}`;
  }
  const text = String(input ?? "").trim();
  const iso = text.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  const local = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  const value = iso ? `${iso[1]}-${iso[2].padStart(2, "0")}-${iso[3].padStart(2, "0")}` : local ? `${local[3]}-${local[2].padStart(2, "0")}-${local[1].padStart(2, "0")}` : null;
  return value && dateSchema.safeParse(value).success ? value : null;
}
const normalize = (input: unknown) => String(input ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
export type ParsedBank = { bank: string; accountLast4: string; periodStart: string; periodEnd: string; openingBalance: number | null; closingBalance: number | null; movements: Array<Omit<MovementEvidence, "id" | "matchId"> & { originalJson: string }>; warnings: string[] };

export async function parseBankFile(buffer: Buffer, extension: string): Promise<ParsedBank> {
  let rows: unknown[][] = [], text = "";
  const warnings: string[] = [];
  if (extension === ".pdf") {
    if (buffer.subarray(0, 5).toString() !== "%PDF-") throw new AppError("El archivo no es un PDF válido", 422);
    try {
      const { PDFParse } = await import("pdf-parse");
      const parser = new PDFParse({ data: new Uint8Array(buffer), isEvalSupported: false });
      try { const result = await parser.getText(); text = result.text; } finally { await parser.destroy(); }
    } catch { throw new AppError("No se pudo leer el PDF. Usa un PDF con texto seleccionable, Excel o CSV.", 422); }
    for (const line of text.split(/\r?\n/)) {
      const match = line.trim().match(/^(\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{4})\s+(.+?)\s+(-?\$?[\d.,]+(?:\s*(?:COP|USD))?)\s*$/i);
      if (match) rows.push([match[1], match[2], match[3]]);
    }
    rows.unshift(["Fecha", "Descripción", "Valor"]);
    warnings.push("PDF: se reconocen líneas de fecha, concepto y valor firmado. Revisa los signos y el número de filas contra el extracto; para varias columnas usa Excel/CSV.");
  } else {
    try {
      if (extension === ".csv") {
        text = new TextDecoder("utf-8").decode(buffer);
        if (text.includes("\uFFFD")) text = new TextDecoder("windows-1252").decode(buffer);
      }
      const workbook = XLSX.read(extension === ".csv" ? text : buffer, { type: extension === ".csv" ? "string" : "buffer", cellDates: true, raw: extension === ".csv", sheetRows: 5100 });
      for (const name of workbook.SheetNames) {
        const candidate = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[name], { header: 1, defval: "", raw: true });
        if (candidate.some((row) => row.some((cell) => /^(fecha|date|fecha movimiento|fecha transaccion)$/.test(normalize(cell))))) { rows = candidate; break; }
      }
      if (!rows.length && workbook.SheetNames[0]) rows = XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], { header: 1, defval: "" });
      text ||= rows.map((row) => row.join(" ")).join("\n");
    } catch { throw new AppError("No se pudo leer el archivo. Revisa el formato y las columnas.", 422); }
  }
  const headerIndex = rows.findIndex((row) => row.some((cell) => /^(fecha|date|fecha movimiento|fecha transaccion)$/.test(normalize(cell))));
  const headers = (rows[headerIndex] ?? []).map(normalize);
  const find = (pattern: RegExp) => headers.findIndex((h) => pattern.test(h));
  const dateColumn = find(/^(fecha|date|fecha movimiento|fecha transaccion)$/);
  const descriptionColumn = find(/^(descripcion|concepto|detalle|description|movimiento)$/);
  const amountColumn = find(/^(valor|importe|monto|amount|valor movimiento)$/);
  const incomeColumn = find(/^(ingreso|ingresos|abono|abonos|credito|creditos|credit)$/);
  const expenseColumn = find(/^(egreso|egresos|cargo|cargos|debito|debitos|debit)$/);
  const referenceColumn = find(/^(referencia|reference|numero transaccion|comprobante)$/);
  const movements: ParsedBank["movements"] = [];
  let rejected = 0;
  for (const row of rows.slice(headerIndex + 1)) {
    if (!row.some((cell) => String(cell).trim())) continue;
    const date = parseBankDate(row[dateColumn]);
    const income = parseBankAmount(row[incomeColumn]) ?? 0, expense = parseBankAmount(row[expenseColumn]) ?? 0;
    const amount = amountColumn >= 0 ? parseBankAmount(row[amountColumn]) : fromCents(toCents(Math.abs(income)) - toCents(Math.abs(expense)));
    if (!date || amount == null || amount === 0 || (income && expense)) { rejected++; continue; }
    movements.push({ date, description: String(row[descriptionColumn] || "Movimiento bancario").slice(0, 500), reference: referenceColumn >= 0 ? String(row[referenceColumn] || "").slice(0, 120) || null : null, amount, category: "UNIDENTIFIED", reason: null, originalJson: JSON.stringify(row) });
  }
  if (rows.length >= 5100 || movements.length > 5000) throw new AppError("Máximo 5.000 movimientos por extracto; divide el archivo en períodos más cortos.", 422);
  if (rejected) warnings.push(`${rejected} filas no se reconocieron como movimientos. Verifica el total y agrega o corrige lo que falte antes de conciliar.`);
  if (!movements.length) warnings.push("No se reconocieron movimientos. Puedes introducirlos manualmente o subir Excel/CSV con Fecha, Descripción, Valor o Ingresos/Egresos y Referencia.");
  if (amountColumn >= 0) warnings.push("La columna Valor se interpreta con signo: positivo es ingreso y negativo es egreso. Verifica la convención del banco.");
  const metadata = (label: RegExp) => {
    const row = rows.find((r) => label.test(normalize(r[0])));
    return row?.slice(1).find((value) => String(value).trim());
  };
  const sorted = movements.map((m) => m.date).sort();
  const declaredStart = parseBankDate(metadata(/^(fecha inicial|desde|inicio|periodo inicial)$/));
  const declaredEnd = parseBankDate(metadata(/^(fecha final|hasta|fin|periodo final)$/));
  const periodMatch = text.match(/(?:per[ií]odo|desde)\D*(\d{1,2}\/\d{1,2}\/\d{4}|\d{4}-\d{2}-\d{2})\s*(?:al|a|hasta|-)\s*(\d{1,2}\/\d{1,2}\/\d{4}|\d{4}-\d{2}-\d{2})/i);
  const periodStart = declaredStart ?? parseBankDate(periodMatch?.[1]) ?? sorted[0] ?? "";
  const periodEnd = declaredEnd ?? parseBankDate(periodMatch?.[2]) ?? sorted.at(-1) ?? "";
  if (!declaredStart && !periodMatch) warnings.push("El período se infirió de las fechas de movimientos; confirma las fechas completas del extracto (puede haber días sin actividad).");
  const account = String(metadata(/^(cuenta|numero de cuenta|account)$/) ?? text.match(/cuenta[^\n\d]*([\d* -]{4,30})/i)?.[1] ?? "").replace(/\D/g, "").slice(-4);
  const bank = String(metadata(/^(banco|entidad|bank)$/) ?? text.match(/\b(Bancolombia|Davivienda|Banco de Bogot[aá]|BBVA|Nequi|Daviplata|Banco Caja Social)\b/i)?.[1] ?? "").slice(0, 120);
  return { bank, accountLast4: account, periodStart, periodEnd, openingBalance: parseBankAmount(metadata(/^saldo inicial$/)), closingBalance: parseBankAmount(metadata(/^saldo final$/)), movements, warnings };
}
