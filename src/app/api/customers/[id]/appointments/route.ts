import { withAuthorization } from "@/lib/authorization";
import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { apiError, AppError } from "@/lib/errors";
import { appointmentInclude, customerBonds, serializeAppointment } from "@/lib/appointments";
async function handleGET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(), { id } = await context.params;
    if (!await db.customer.count({ where: { id, businessId: session.businessId } })) throw new AppError("Cliente no encontrado.", 404);
    const page = Math.max(0, Math.min(100000, Number(request.nextUrl.searchParams.get("page")) || 0));
    const [bonds, appointments, total] = await Promise.all([customerBonds(session.businessId, id), db.appointment.findMany({ where: { businessId: session.businessId, customerId: id }, include: appointmentInclude, orderBy: [{ startsAt: "desc" }, { id: "desc" }], skip: Math.floor(page) * 50, take: 50 }), db.appointment.count({ where: { businessId: session.businessId, customerId: id } })]);
    return NextResponse.json({ bonds, appointments: appointments.map(serializeAppointment), total });
  } catch (e) { return apiError(e); }
}

export const GET = withAuthorization("/api/customers/[id]/appointments", "GET", handleGET);
