import { withAuthorization } from "@/lib/authorization";
import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { apiError, AppError } from "@/lib/errors";
import { expenseSchema } from "@/lib/validators";

function serializeExpense<T extends { amount: unknown }>(expense: T) {
  return { ...expense, amount: Number(expense.amount) };
}

async function handleGET(request: NextRequest) {
  try {
    const session = await requireSession();
    const search = request.nextUrl.searchParams.get("search")?.trim();
    const expenses = await db.expense.findMany({
      where: {
        businessId: session.businessId,
        active: true,
        ...(search ? { OR: [{ description: { contains: search } }, { category: { contains: search } }, { notes: { contains: search } }] } : {}),
      },
      include: { supplier: { select: { id: true, name: true } }, user: { select: { name: true } } },
      orderBy: { spentAt: "desc" },
      take: 500,
    });
    return NextResponse.json(expenses.map(serializeExpense));
  } catch (error) {
    return apiError(error);
  }
}

async function handlePOST(request: Request) {
  try {
    const session = await requireSession();
    const input = expenseSchema.parse(await request.json());
    if (input.supplierId) {
      const supplier = await db.supplier.findFirst({ where: { id: input.supplierId, businessId: session.businessId, active: true }, select: { id: true } });
      if (!supplier) throw new AppError("El proveedor no pertenece al negocio.", 422);
    }
    const expense = await db.$transaction(async (tx) => {
      const created = await tx.expense.create({ data: { ...input, businessId: session.businessId, userId: session.userId, recurrence: input.recurring ? input.recurrence : null } });
      await writeAudit(tx, { businessId: session.businessId, userId: session.userId, action: "CREATE", entity: "EXPENSE", entityId: created.id, summary: `Registró el gasto ${created.description} por ${input.amount}` });
      return created;
    });
    return NextResponse.json(serializeExpense(expense), { status: 201 });
  } catch (error) {
    return apiError(error);
  }
}

export const GET = withAuthorization("/api/expenses", "GET", handleGET);
export const POST = withAuthorization("/api/expenses", "POST", handlePOST);
