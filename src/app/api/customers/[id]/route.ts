import { customerWhere } from "@/lib/record-ownership";
import { withAuthorization } from "@/lib/authorization";
import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { apiError, AppError } from "@/lib/errors";
import { customerSchema } from "@/lib/validators";
import { writeAudit } from "@/lib/audit";

type Context = { params: Promise<{ id: string }> };

async function handlePATCH(request: Request, context: Context) {
  try {
    const session = await requireSession(); const { id } = await context.params; const raw=await request.json();const input = session.role==="ADMIN"?customerSchema.parse(raw):customerSchema.omit({notes:true}).strict().parse(raw);
    const existing = await db.customer.findFirst({ where: { id, ...customerWhere(session), active: true } });
    if (!existing) throw new AppError("Cliente no encontrado.", 404, "NOT_FOUND");
    const customer = await db.$transaction(async (tx) => {
      const updated = await tx.customer.update({ where: { id }, data: input });
      await writeAudit(tx, { businessId: session.businessId, userId: session.userId, action: "UPDATE", entity: "CUSTOMER", entityId: id, summary: `Actualizó el cliente ${updated.name}` });
      return updated;
    });
    return NextResponse.json(session.role==="ADMIN"?customer:{id:customer.id,name:customer.name,phone:customer.phone,email:customer.email,document:customer.document});
  } catch (error) { return apiError(error); }
}

async function handleDELETE(_: Request, context: Context) {
  try {
    const session = await requireSession(); const { id } = await context.params;
    const existing = await db.customer.findFirst({ where: { id, ...customerWhere(session), active: true } });
    if (!existing) throw new AppError("Cliente no encontrado.", 404, "NOT_FOUND");
    await db.$transaction(async (tx) => {
      await tx.customer.update({ where: { id }, data: { active: false } });
      await writeAudit(tx, { businessId: session.businessId, userId: session.userId, action: "ARCHIVE", entity: "CUSTOMER", entityId: id, summary: `Archivó el cliente ${existing.name}` });
    });
    return NextResponse.json({ ok: true });
  } catch (error) { return apiError(error); }
}

export const PATCH = withAuthorization("/api/customers/[id]", "PATCH", handlePATCH);
export const DELETE = withAuthorization("/api/customers/[id]", "DELETE", handleDELETE);
