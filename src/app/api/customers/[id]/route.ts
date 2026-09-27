import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { apiError, AppError } from "@/lib/errors";
import { customerSchema } from "@/lib/validators";
import { writeAudit } from "@/lib/audit";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  try {
    const session = await requireSession(); const { id } = await context.params; const input = customerSchema.parse(await request.json());
    const existing = await db.customer.findFirst({ where: { id, businessId: session.businessId, active: true } });
    if (!existing) throw new AppError("Cliente no encontrado.", 404, "NOT_FOUND");
    const customer = await db.$transaction(async (tx) => {
      const updated = await tx.customer.update({ where: { id }, data: input });
      await writeAudit(tx, { businessId: session.businessId, userId: session.userId, action: "UPDATE", entity: "CUSTOMER", entityId: id, summary: `Actualizó el cliente ${updated.name}` });
      return updated;
    });
    return NextResponse.json(customer);
  } catch (error) { return apiError(error); }
}

export async function DELETE(_: Request, context: Context) {
  try {
    const session = await requireSession(); const { id } = await context.params;
    const existing = await db.customer.findFirst({ where: { id, businessId: session.businessId, active: true } });
    if (!existing) throw new AppError("Cliente no encontrado.", 404, "NOT_FOUND");
    await db.$transaction(async (tx) => {
      await tx.customer.update({ where: { id }, data: { active: false } });
      await writeAudit(tx, { businessId: session.businessId, userId: session.userId, action: "ARCHIVE", entity: "CUSTOMER", entityId: id, summary: `Archivó el cliente ${existing.name}` });
    });
    return NextResponse.json({ ok: true });
  } catch (error) { return apiError(error); }
}
