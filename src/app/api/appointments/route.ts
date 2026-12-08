import { withAuthorization } from "@/lib/authorization";
import { requireAppointmentsEnabled } from "@/lib/appointment-access";
import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { apiError, AppError } from "@/lib/errors";
import { appointmentInclude, saveAppointment, serializeAppointment } from "@/lib/appointments";
import { appointmentDocuments } from "@/lib/consents";

async function handleGET(request: NextRequest) {
  try {
    const session = await requireSession(), q = request.nextUrl.searchParams;
    await requireAppointmentsEnabled(session.businessId);
    const start = new Date(q.get("start") ?? ""), end = new Date(q.get("end") ?? "");
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start || end.getTime() - start.getTime() > 367 * 86400000) throw new AppError("Selecciona un intervalo válido de hasta un año.", 422);
    const records = await db.appointment.findMany({ where: { businessId: session.businessId, ...(q.get("archived")==="true"?{OR:[{status:"ARCHIVED"},{events:{some:{action:"HIDDEN_FROM_AGENDA"}}}]}:{status:{not:"ARCHIVED"},events:{none:{action:"HIDDEN_FROM_AGENDA"}}}), startsAt: { lt: end }, endsAt: { gt: start }, ...(q.get("customerId") ? { customerId: q.get("customerId")! } : {}) }, include: appointmentInclude, orderBy: { startsAt: "asc" } });
    return NextResponse.json(await Promise.all(records.map(async record => {
      const documents = await appointmentDocuments(db, session.businessId, record.id);
      const documentStatus = documents.complete ? "GREEN" : documents.items.some(i => i.documents.some(d => d.requiresSignature && d.status !== "SIGNED")) ? "RED" : "YELLOW";
      return { ...serializeAppointment(record), documentStatus };
    })), { headers: { "Cache-Control": "no-store, private" } });
  } catch (e) { return apiError(e); }
}
async function handlePOST(request: Request) {
  try { return NextResponse.json(await saveAppointment(await requireSession(), await request.json()), { status: 201 }); } catch (e) { return apiError(e); }
}

export const GET = withAuthorization("/api/appointments", "GET", handleGET);
export const POST = withAuthorization("/api/appointments", "POST", handlePOST);
