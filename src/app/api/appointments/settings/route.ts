import { withAuthorization } from "@/lib/authorization";
import { requireAppointmentsEnabled } from "@/lib/appointment-access";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { apiError, AppError } from "@/lib/errors";
import { getPromotionalPrice } from "@/lib/promotions";
import { hoursSchema, reservedStates } from "@/lib/appointment-rules";
import { lockSchedule, scheduleTransaction } from "@/lib/appointments";
import { writeAudit } from "@/lib/audit";
async function handleGET() {
  try {
    const session = await requireSession();
    await requireAppointmentsEnabled(session.businessId);
    const [settings, services] = await Promise.all([db.scheduleSettings.findUnique({ where: { businessId: session.businessId } }), db.product.findMany({ where: { businessId: session.businessId, type: "SERVICE", active: true }, include: { bookingProfile: true, promotionLinks: { include: { promotion: true } } }, orderBy: { name: "asc" } })]);
    return NextResponse.json({ settings: settings ? { spaces: settings.spaces, hours: JSON.parse(settings.hoursJson) } : null, userId: session.userId, services: services.map(p => ({ id: p.id, name: p.name, category: p.category, appointmentValuesRequired:p.appointmentValuesRequired, durationMinutes: p.appointmentValuesRequired?null:p.bookingProfile?.durationMinutes ?? null, ...getPromotionalPrice(Number(p.price), p.promotionLinks) })) });
  } catch (e) { return apiError(e); }
}
async function handlePUT(request: Request) {
  try {
    const session = await requireSession();
    await requireAppointmentsEnabled(session.businessId);
    if (session.role !== "ADMIN") throw new AppError("Solo un administrador puede configurar la agenda.", 403);
    const input = z.object({ spaces: z.number().int().min(1).max(100), hours: hoursSchema.min(1), services: z.array(z.object({ productId: z.string(), durationMinutes: z.number().int().min(5).max(720).nullable() })).max(3000) }).parse(await request.json());
    await scheduleTransaction(async tx => {
      await lockSchedule(tx, session.businessId);
      await requireAppointmentsEnabled(session.businessId, tx);
      if (await tx.appointment.count({ where: { businessId: session.businessId, space: { gt: input.spaces }, status: { in: reservedStates } } })) throw new AppError("Hay citas en espacios que intentas quitar. Reprograma esas citas primero.", 409);
      const ids = [...new Set(input.services.map(s => s.productId))];
      if (await tx.product.count({ where: { id: { in: ids }, businessId: session.businessId, type: "SERVICE", active: true } }) !== ids.length) throw new AppError("Servicio no disponible.", 422);
      await tx.scheduleSettings.upsert({ where: { businessId: session.businessId }, create: { businessId: session.businessId, spaces: input.spaces, hoursJson: JSON.stringify(input.hours) }, update: { spaces: input.spaces, hoursJson: JSON.stringify(input.hours) } });
      for (const s of input.services) {
        if (s.durationMinutes === null) {
          await tx.serviceBookingProfile.deleteMany({ where: { productId: s.productId, businessId: session.businessId } });
        } else {
          await tx.serviceBookingProfile.upsert({ where: { productId: s.productId }, create: { productId: s.productId, durationMinutes: s.durationMinutes, businessId: session.businessId }, update: { durationMinutes: s.durationMinutes } });
        }
      }
      await writeAudit(tx, { businessId: session.businessId, userId: session.userId, action: "UPDATE", entity: "SCHEDULE", entityId: session.businessId, summary: "Configuró espacios, horarios y duración de servicios" });
    });
    return NextResponse.json({ ok: true });
  } catch (e) { return apiError(e); }
}

export const GET = withAuthorization("/api/appointments/settings", "GET", handleGET);
export const PUT = withAuthorization("/api/appointments/settings", "PUT", handlePUT);
