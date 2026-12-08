import { withAuthorization } from "@/lib/authorization";
import path from "node:path";
import PDFDocument from "pdfkit";
import * as XLSX from "xlsx";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { apiError, AppError } from "@/lib/errors";
import { buildBankReport, getStatement, requireBankAdmin, type BankReport } from "@/lib/bank-reconciliation";
import { bankStatuses } from "@/lib/bank-core";
import { readTenantMedia } from "@/lib/media";
export const runtime = "nodejs";
function safeCell(value: string) { return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value; }
async function handleGET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireBankAdmin(), { id } = await context.params;
    const statement = await getStatement(db, session.businessId, id), format = request.nextUrl.searchParams.get("format");
    const privateHeaders = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
    if (format === "original") {
      const bytes = await readTenantMedia(session.businessId, statement.originalPath);
      const extension = path.extname(statement.originalPath);
      const mime = ({ ".pdf": "application/pdf", ".csv": "text/csv", ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", ".xls": "application/vnd.ms-excel" } as Record<string, string>)[extension];
      return new NextResponse(new Uint8Array(bytes), { headers: { ...privateHeaders, "Content-Type": mime, "Content-Disposition": `attachment; filename="extracto-original${extension}"` } });
    }
    if (!["pdf", "xlsx"].includes(format ?? "")) throw new AppError("Formato de exportación inválido.", 422);
    if (statement.status === "DRAFT") throw new AppError("Revisa el extracto antes de exportarlo.", 422);
    const runId = request.nextUrl.searchParams.get("run");
    const run = runId ? statement.runs.find((r) => r.id === runId) : statement.status === "FINALIZED" ? statement.runs[0] : null;
    if (runId && !run) throw new AppError("Versión no encontrada.", 404);
    const report: BankReport = run ? JSON.parse(run.reportJson) : await buildBankReport(session.businessId, id);
    const summary = [
      ["Negocio", report.business.name], ["Banco", report.statement.bank], ["Cuenta (últimos dígitos)", report.statement.accountLast4],
      ["Desde (incluido)", report.statement.periodStart], ["Hasta (incluido)", report.statement.periodEnd], ["Zona horaria", report.business.timezone], ["Moneda", report.business.currency],
      ["Fecha del análisis", report.generatedAt], ["Ventas registradas", report.totals.invoiced], ["Cobros efectivos", report.totals.collected],
      ["Cobros bancarios esperados", report.totals.expected], ["Ingresos bancarios de ventas", report.totals.bankSales], ["Diferencia banco - sistema", report.totals.difference],
      ["Ingresos sin identificar", report.totals.unclassifiedIncome], ["Comisiones", report.totals.commissions], ["Devoluciones", report.totals.refunds], ["Porcentaje conciliado", report.totals.percent], ["Movimientos conciliados", report.totals.matchedMovements], ["Movimientos pendientes", report.totals.pendingMovements], ["Faltante por justificar", report.totals.missing], ["Excedente por justificar", report.totals.surplus],
      ["Observaciones", report.statement.notes ?? ""],
    ];
    const movements = report.movements.map((m) => ({ Fecha: m.date, Movimiento: safeCell(m.description), Referencia: safeCell(m.reference ?? ""), Sistema: m.matchId ? report.movements.filter((row) => row.matchId === m.matchId).length === 1 ? report.matches.find((match) => match.id === m.matchId)?.paymentAmount ?? 0 : "Ver relación agrupada" : 0, Banco: m.amount, Estado: bankStatuses[m.status], Categoría: m.category, Justificación: safeCell(m.reason ?? ""), Relación: m.matchId ?? "" }));
    const payments = report.payments.map((p) => ({ Fecha: p.date, Venta: safeCell(p.number), Referencia: safeCell(p.reference ?? ""), Sistema: p.amount, Relacionado: p.matched, "Pendiente en banco": p.remaining, Medio: p.method, Evidencia: p.source }));
    let bytes: Buffer, mime: string;
    if (format === "xlsx") {
      const book = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(summary.map((row) => row.map((cell) => typeof cell === "string" ? safeCell(cell) : cell))), "Resumen");
      XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(movements), "Movimientos banco");
      XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(payments), "Cobros sistema");
      XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(report.matches.flatMap((m) => m.payments.map((p) => ({ Relación: m.id, Venta: safeCell(p.number), "Cobro asignado": p.allocated, "Banco agrupado": m.bankAmount, "Sistema agrupado": m.paymentAmount, Observación: safeCell(m.reason) })))), "Relaciones");
      XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(report.categories), "Balance categorías");
      bytes = XLSX.write(book, { type: "buffer", bookType: "xlsx" }); mime = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    } else {
      bytes = await new Promise<Buffer>((resolve, reject) => {
        const doc = new PDFDocument({ size: "A4", margin: 42, bufferPages: true });
        const chunks: Buffer[] = []; doc.on("data", (chunk) => chunks.push(chunk)); doc.on("end", () => resolve(Buffer.concat(chunks))); doc.on("error", reject);
        doc.fontSize(19).text("Conciliación bancaria"); doc.moveDown();
        const line = (text: string) => { if (doc.y > 740) doc.addPage(); doc.fontSize(9).text(text, { lineGap: 4 }); };
        summary.forEach(([label, value]) => line(`${label}: ${typeof value === "number" ? value.toFixed(2) : value}`));
        doc.moveDown(); line("MOVIMIENTOS BANCARIOS · moneda " + report.business.currency);
        movements.forEach((m) => line(`${m.Fecha} | ${m.Movimiento} | Sistema: ${typeof m.Sistema === "number" ? m.Sistema.toFixed(2) : m.Sistema} | Banco: ${m.Banco.toFixed(2)} | ${m.Estado}\nReferencia: ${m.Referencia || "-"} | ${m.Justificación || "Sin observación"}`));
        doc.addPage(); line("COBROS DEL SISTEMA · mismo período del extracto");
        payments.forEach((p) => line(`${p.Fecha} | ${p.Venta} | ${p.Medio} | Sistema: ${p.Sistema.toFixed(2)} | Pendiente: ${p["Pendiente en banco"].toFixed(2)}\n${p.Evidencia}`));
        doc.moveDown(); line("RELACIONES CONFIRMADAS");
        report.matches.forEach((m) => line(`${m.payments.map((p) => `${p.number}: ${p.allocated.toFixed(2)}`).join(" + ")} | Banco: ${m.bankAmount.toFixed(2)} | Sistema: ${m.paymentAmount.toFixed(2)} | ${m.reason}`));
        doc.moveDown(); line("BALANCE POR CATEGORÍAS");
        report.categories.forEach((row) => line(`${row.type === "PRODUCT" ? "Productos" : row.type === "SERVICE" ? "Servicios" : "Sin clasificación verificable"} | Sistema: ${row.expected.toFixed(2)} | Banco relacionado: ${row.bank.toFixed(2)} | Diferencia: ${row.difference.toFixed(2)}`));
        report.statement.warnings.forEach((warning) => line(`Observación de lectura: ${warning}`));
        line("Los ingresos sin identificar no se clasifican como ventas. Las coincidencias aproximadas requieren confirmación administrativa. El archivo original y las revisiones se conservan.");
        doc.end();
      }); mime = "application/pdf";
    }
    return new NextResponse(new Uint8Array(bytes), { headers: { ...privateHeaders, "Content-Type": mime, "Content-Disposition": `attachment; filename="conciliacion-${report.statement.periodStart}-${report.statement.periodEnd}.${format}"` } });
  } catch (error) { return apiError(error); }
}

export const GET = withAuthorization("/api/bank-statements/[id]/export", "GET", handleGET);
