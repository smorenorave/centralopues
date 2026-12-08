import { withAuthorization } from "@/lib/authorization";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { apiError, AppError } from "@/lib/errors";
import { requireBankAdmin } from "@/lib/bank-reconciliation";
import { parseBankFile } from "@/lib/bank-parser";
import { resolveMediaPath, removeTenantMedia } from "@/lib/media";
import { writeAudit } from "@/lib/audit";
export const runtime = "nodejs";
async function handleGET() {
  try {
    const session = await requireBankAdmin();
    const statements = await db.bankStatement.findMany({ where: { businessId: session.businessId }, select: { id: true, bank: true, accountLast4: true, filename: true, status: true, periodStart: true, periodEnd: true, createdAt: true, _count: { select: { movements: true, runs: true } } }, orderBy: { createdAt: "desc" } });
    return NextResponse.json(statements, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return apiError(error); }
}
async function handlePOST(request: Request) {
  let originalPath: string | null = null, businessId: string | null = null;
  try {
    const session = await requireBankAdmin(); businessId = session.businessId;
    const file = (await request.formData()).get("file");
    if (!(file instanceof File) || !file.size || file.size > 10 * 1024 * 1024) throw new AppError("Selecciona un extracto de hasta 10 MB.", 422);
    const extension = path.extname(file.name).toLowerCase();
    if (![".pdf", ".csv", ".xlsx", ".xls"].includes(extension)) throw new AppError("Usa PDF, Excel (.xlsx/.xls) o CSV.", 422);
    const bytes = Buffer.from(await file.arrayBuffer()), fileHash = createHash("sha256").update(bytes).digest("hex");
    const existing = await db.bankStatement.findUnique({ where: { businessId_fileHash: { businessId, fileHash } } });
    if (existing) return NextResponse.json({ id: existing.id, duplicate: true });
    const parsed = await parseBankFile(bytes, extension);
    originalPath = path.join("businesses", businessId, "bank-statements", `${randomUUID()}${extension}`);
    const absolute = resolveMediaPath(originalPath);
    await mkdir(path.dirname(absolute), { recursive: true }); await writeFile(absolute, bytes, { flag: "wx" });
    const statement = await db.$transaction(async (tx) => {
      const created = await tx.bankStatement.create({ data: { businessId: session.businessId, fileHash, originalPath: originalPath!, filename: path.basename(file.name).slice(0, 200), bank: parsed.bank, accountLast4: parsed.accountLast4, periodStart: parsed.periodStart, periodEnd: parsed.periodEnd, openingBalance: parsed.openingBalance, closingBalance: parsed.closingBalance, methodsJson: JSON.stringify(["TRANSFER", "CARD"]), warningsJson: JSON.stringify(parsed.warnings) } });
      if (parsed.movements.length) await tx.bankMovement.createMany({ data: parsed.movements.map((m, rowIndex) => ({ ...m, businessId: session.businessId, statementId: created.id, rowIndex })) });
      await writeAudit(tx, { businessId: session.businessId, userId: session.userId, action: "IMPORT", entity: "BANK_STATEMENT", entityId: created.id, summary: "Importó un extracto para revisión", data: { fileHash, rows: parsed.movements.length, warnings: parsed.warnings } });
      return created;
    });
    return NextResponse.json({ id: statement.id, duplicate: false }, { status: 201 });
  } catch (error) {
    if (originalPath && businessId) await removeTenantMedia(businessId, originalPath);
    return apiError(error);
  }
}

export const GET = withAuthorization("/api/bank-statements", "GET", handleGET);
export const POST = withAuthorization("/api/bank-statements", "POST", handlePOST);
