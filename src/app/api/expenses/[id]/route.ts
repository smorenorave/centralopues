import { withAuthorization } from "@/lib/authorization";
import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { apiError, AppError } from "@/lib/errors";
import { expenseSchema } from "@/lib/validators";

type Context = { params: Promise<{ id: string }> };

async function handlePATCH(request: Request, context: Context) {
  try {
    const session = await requireSession();
    const { id } = await context.params;
    const input = expenseSchema.parse(await request.json());
    const existing = await db.expense.findFirst({ where: { id, businessId: session.businessId, active: true } });
    if (!existing) throw new AppError("Gasto no encontrado.", 404, "NOT_FOUND");
    if (input.supplierId) {
      const supplier = await db.supplier.findFirst({ where: { id: input.supplierId, businessId: session.businessId, active: true }, select: { id: true } });
      if (!supplier) throw new AppError("El proveedor no pertenece al negocio.", 422);
    }
    const expense = await db.$transaction(async (tx) => {
      const updated = await tx.expense.update({ where: { id }, data: { ...input, recurrence: input.recurring ? input.recurrence : null } });
      await writeAudit(tx, { businessId: session.businessId, userId: session.userId, action: "UPDATE", entity: "EXPENSE", entityId: id, summary: `Actualizó el gasto ${updated.description}` });
      return updated;
    });
    return NextResponse.json({ ...expense, amount: Number(expense.amount) });
  } catch (error) {
    return apiError(error);
  }
}

async function handleDELETE(_: Request, context: Context) {
  try {
    const session = await requireSession();
    const { id } = await context.params;
    const existing = await db.expense.findFirst({ where: { id, businessId: session.businessId, active: true } });
    if (!existing) throw new AppError("Gasto no encontrado.", 404, "NOT_FOUND");
    await db.$transaction(async (tx) => {
      await tx.expense.updateMany({ where: { id, businessId: session.businessId }, data: { active: false } });
      await writeAudit(tx, { businessId: session.businessId, userId: session.userId, action: "ARCHIVE", entity: "EXPENSE", entityId: id, summary: `Eliminó el gasto ${existing.description}` });
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError(error);
  }
}

export const PATCH = withAuthorization("/api/expenses/[id]", "PATCH", handlePATCH);
export const DELETE = withAuthorization("/api/expenses/[id]", "DELETE", handleDELETE);
