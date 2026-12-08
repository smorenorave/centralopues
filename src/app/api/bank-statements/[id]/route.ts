import { withAuthorization } from "@/lib/authorization";
import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { apiError, AppError } from "@/lib/errors";
import { buildBankReport, getStatement, lockBankBusiness, paymentEvidence, requireBankAdmin, type PaymentAllocation } from "@/lib/bank-reconciliation";
import { bankCategories, statementReviewSchema } from "@/lib/bank-core";
import { fromCents, toCents } from "@/lib/money";
import { writeAudit } from "@/lib/audit";
type Context = { params: Promise<{ id: string }> };
async function handleGET(request: NextRequest, context: Context) {
  try {
    const session = await requireBankAdmin(), { id } = await context.params;
    const statement = await getStatement(db, session.businessId, id);
    const runId = request.nextUrl.searchParams.get("run");
    if (runId || statement.status === "FINALIZED") {
      const run = runId ? statement.runs.find((r) => r.id === runId) : statement.runs[0];
      if (!run) throw new AppError("Versión guardada no encontrada.", 404);
      return NextResponse.json({ ...JSON.parse(run.reportJson), savedRun: { id: run.id, createdAt: run.createdAt }, runs: statement.runs.map((r) => ({ id: r.id, createdAt: r.createdAt })) }, { headers: { "Cache-Control": "private, no-store" } });
    }
    if (statement.status === "DRAFT") return NextResponse.json({ draft: true, statement: { ...statement, originalPath: undefined, runs: undefined, matches: undefined, openingBalance: statement.openingBalance == null ? null : Number(statement.openingBalance), closingBalance: statement.closingBalance == null ? null : Number(statement.closingBalance), warnings: JSON.parse(statement.warningsJson), methods: JSON.parse(statement.methodsJson) }, movements: statement.movements.map((m) => ({ ...m, amount: Number(m.amount) })) }, { headers: { "Cache-Control": "private, no-store" } });
    return NextResponse.json(await buildBankReport(session.businessId, id), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return apiError(error); }
}
const matchSchema = z.object({ action: z.literal("MATCH"), movementIds: z.array(z.string()).min(1).max(100), payments: z.array(z.object({ key: z.string(), amount: z.number().finite().positive().max(999999999999).refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < .01, "Usa máximo dos decimales") })).min(1).max(100), reason: z.string().trim().min(5).max(2000) });
const classifySchema = z.object({ action: z.literal("CLASSIFY"), movementId: z.string(), category: z.enum(Object.keys(bankCategories) as [keyof typeof bankCategories, ...(keyof typeof bankCategories)[]]), reason: z.string().trim().min(5).max(2000) });
async function handlePATCH(request: Request, context: Context) {
  try {
    const session = await requireBankAdmin(), { id } = await context.params;
    const body = await request.json();
    await db.$transaction(async (tx) => {
      await lockBankBusiness(tx, session.businessId);
      const statement = await getStatement(tx, session.businessId, id);
      if (body.action === "REOPEN") {
        if (typeof body.reason !== "string" || body.reason.trim().length < 5) throw new AppError("Explica la corrección que quieres realizar.", 422);
        await tx.bankStatement.update({ where: { id }, data: { status: "READY", version: { increment: 1 } } });
        await writeAudit(tx, { businessId: session.businessId, userId: session.userId, action: "REOPEN", entity: "BANK_STATEMENT", entityId: id, summary: "Reabrió la conciliación conservando sus versiones", data: { reason: body.reason } });
        return;
      }
      if (statement.status === "FINALIZED") throw new AppError("Reabre la conciliación para corregirla; la versión guardada se conserva.", 409);
      if (body.action === "REVIEW") {
        const input = statementReviewSchema.parse(body);
        if (statement.version !== input.version) throw new AppError("El extracto cambió. Recarga antes de guardar.", 409);
        if (statement.matches.length) throw new AppError("Desvincula las coincidencias antes de cambiar datos del extracto.", 409);
        const ids = input.movements.flatMap((m) => m.id ? [m.id] : []);
        if (new Set(ids).size !== ids.length || statement.movements.some((m) => !ids.includes(m.id)) || ids.some((key) => !statement.movements.some((m) => m.id === key))) throw new AppError("No puedes borrar filas originales ni usar movimientos de otro extracto.", 422);
        const corrected = input.movements.some((m) => { const before = statement.movements.find((r) => r.id === m.id); return !before || before.date !== m.date || before.description !== m.description || before.reference !== m.reference || toCents(Number(before.amount)) !== toCents(m.amount); });
        if (corrected && input.notes.trim().length < 5) throw new AppError("Explica en Observaciones las correcciones o filas añadidas.", 422);
        // Release old unique keys inside the locked transaction before assigning reviewed fingerprints.
        await tx.bankMovement.updateMany({ where: { businessId: session.businessId, statementId: id }, data: { fingerprint: null } });
        const occurrences = new Map<string, number>();
        const duplicates: string[] = [];
        for (const [rowIndex, m] of input.movements.entries()) {
          const key = JSON.stringify([input.bank.toLowerCase(), input.accountLast4, m.date, m.description.trim().toLowerCase(), m.reference, toCents(m.amount)]);
          const occurrence = occurrences.get(key) ?? 0; occurrences.set(key, occurrence + 1);
          const fingerprint = createHash("sha256").update(`${key}:${occurrence}`).digest("hex");
          const duplicate = await tx.bankMovement.findUnique({ where: { businessId_fingerprint: { businessId: session.businessId, fingerprint } } });
          if (duplicate && duplicate.statementId !== id) {
            duplicates.push(`${m.date} · ${m.description}`);
            // Keep evidence in the original file/audit; overlapping files cannot claim it twice.
            if (m.id) await tx.bankMovement.delete({ where: { id: m.id } });
            continue;
          }
          const { id: movementId, ...data } = m;
          if (movementId) await tx.bankMovement.update({ where: { id: movementId }, data: { ...data, fingerprint } });
          else await tx.bankMovement.create({ data: { ...data, businessId: session.businessId, statementId: id, rowIndex, fingerprint, originalJson: JSON.stringify({ manuallyEntered: true, row: data, userId: session.userId }) } });
        }
        const warnings = JSON.parse(statement.warningsJson) as string[];
        if (duplicates.length) warnings.push(`${duplicates.length} movimientos ya incluidos en otro extracto fueron omitidos: ${duplicates.join("; ")}`);
        const { movements, methods, version: _version, ...metadata } = input;
        void _version;
        await tx.bankStatement.update({ where: { id }, data: { ...metadata, methodsJson: JSON.stringify(methods), status: "READY", version: { increment: 1 }, warningsJson: JSON.stringify(warnings) } });
        await writeAudit(tx, { businessId: session.businessId, userId: session.userId, action: "REVIEW", entity: "BANK_STATEMENT", entityId: id, summary: "Revisó las fechas, importes y clasificación del extracto", data: { before: { bank: statement.bank, accountLast4: statement.accountLast4, periodStart: statement.periodStart, periodEnd: statement.periodEnd, movements: statement.movements.map((m) => ({ ...m, amount: Number(m.amount) })) }, after: { ...metadata, methods, movements }, duplicates } });
        return;
      }
      if (statement.status === "DRAFT") throw new AppError("Revisa y confirma el extracto antes de conciliar.", 409);
      if (body.action === "MATCH") {
        const input = matchSchema.parse(body);
        if (new Set(input.movementIds).size !== input.movementIds.length || new Set(input.payments.map((p) => p.key)).size !== input.payments.length) throw new AppError("No repitas movimientos ni pagos.", 422);
        const movements = statement.movements.filter((m) => input.movementIds.includes(m.id));
        if (movements.length !== input.movementIds.length || movements.some((m) => m.matchId || Number(m.amount) <= 0 || !["SALE", "UNIDENTIFIED"].includes(m.category))) throw new AppError("Selecciona ingresos disponibles de este extracto.", 409);
        const business = await tx.business.findUniqueOrThrow({ where: { id: session.businessId } });
        const evidence = await paymentEvidence(tx, session.businessId, statement.periodStart, statement.periodEnd, JSON.parse(statement.methodsJson), business.timezone);
        const allocations = input.payments.map((selected) => {
          const payment = evidence.payments.find((p) => p.key === selected.key);
          if (!payment || toCents(selected.amount) > toCents(payment.remaining) || toCents(selected.amount) <= 0) throw new AppError("Un pago no pertenece al período o ya está conciliado por ese importe.", 409);
          return { ...payment, allocated: fromCents(toCents(selected.amount)) };
        });
        const bankAmount = fromCents(movements.reduce((sum, m) => sum + toCents(Number(m.amount)), 0));
        const paymentAmount = fromCents(allocations.reduce((sum, p) => sum + toCents(p.allocated), 0));
        const match = await tx.bankMatch.create({ data: { businessId: session.businessId, statementId: id, userId: session.userId, bankAmount, paymentAmount, paymentsJson: JSON.stringify(allocations), reason: input.reason } });
        await tx.bankMovement.updateMany({ where: { businessId: session.businessId, statementId: id, id: { in: input.movementIds }, matchId: null }, data: { matchId: match.id, category: "SALE", reason: input.reason } });
        await writeAudit(tx, { businessId: session.businessId, userId: session.userId, action: "MATCH", entity: "BANK_MATCH", entityId: match.id, summary: "Confirmó una relación entre movimientos y cobros", data: { movementIds: input.movementIds, payments: allocations, bankAmount, paymentAmount, reason: input.reason } });
      } else if (body.action === "REVERSE") {
        const match = statement.matches.find((m) => m.id === body.matchId);
        if (!match || typeof body.reason !== "string" || body.reason.trim().length < 5) throw new AppError("Selecciona la relación y explica la corrección.", 422);
        await tx.bankMovement.updateMany({ where: { businessId: session.businessId, matchId: match.id }, data: { matchId: null, category: "UNIDENTIFIED", reason: null } });
        await tx.bankMatch.update({ where: { id: match.id }, data: { status: "REVERSED", reversedAt: new Date() } });
        await writeAudit(tx, { businessId: session.businessId, userId: session.userId, action: "REVERSE", entity: "BANK_MATCH", entityId: match.id, summary: "Desvinculó una conciliación conservando la relación original", data: { reason: body.reason, previous: JSON.parse(match.paymentsJson) as PaymentAllocation[] } });
      } else if (body.action === "CLASSIFY") {
        const input = classifySchema.parse(body), movement = statement.movements.find((m) => m.id === input.movementId);
        if (!movement || movement.matchId) throw new AppError("Desvincula el movimiento antes de reclasificarlo.", 409);
        if (input.category === "SALE" && Number(movement.amount) <= 0) throw new AppError("Una salida no es un ingreso por ventas.", 422);
        await tx.bankMovement.update({ where: { id: movement.id }, data: { category: input.category, reason: input.reason } });
        await writeAudit(tx, { businessId: session.businessId, userId: session.userId, action: "CLASSIFY", entity: "BANK_MOVEMENT", entityId: movement.id, summary: "Clasificó un movimiento bancario", data: { before: { category: movement.category, reason: movement.reason }, after: input } });
      } else if (body.action === "FINALIZE") {
        await tx.bankStatement.update({ where: { id }, data: { status: "FINALIZED" } });
        const report = await buildBankReport(session.businessId, id, tx);
        const run = await tx.reconciliationRun.create({ data: { businessId: session.businessId, statementId: id, userId: session.userId, reportJson: JSON.stringify(report) } });
        await writeAudit(tx, { businessId: session.businessId, userId: session.userId, action: "SAVE", entity: "BANK_STATEMENT", entityId: id, summary: "Guardó una versión de conciliación bancaria", data: { runId: run.id, totals: report.totals } });
      } else throw new AppError("Acción no válida.", 422);
    }, { timeout: 60_000 });
    return NextResponse.json({ ok: true });
  } catch (error) { return apiError(error); }
}

export const GET = withAuthorization("/api/bank-statements/[id]", "GET", handleGET);
export const PATCH = withAuthorization("/api/bank-statements/[id]", "PATCH", handlePATCH);
