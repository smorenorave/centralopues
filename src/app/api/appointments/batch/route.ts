import { withAuthorization } from "@/lib/authorization";
import { requireAppointmentsEnabled } from "@/lib/appointment-access";
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireSession } from '@/lib/auth';
import { apiError, AppError } from '@/lib/errors';
import { appointmentSchema } from '@/lib/appointment-rules';
import { saveAppointment, scheduleTransaction, lockSchedule } from '@/lib/appointments';

const schema = z.object({ appointments: z.array(appointmentSchema).min(1).max(50) });
async function handlePOST(request: Request) {
  try {
    const session = await requireSession(), { appointments } = schema.parse(await request.json());
    const first = appointments[0];
    if (new Set(appointments.map(a => a.requestKey)).size !== appointments.length || appointments.some(a => a.customerId !== first.customerId || a.items.length !== 1 || !a.items[0].bondLineId || a.items[0].bondLineId !== first.items[0].bondLineId)) throw new AppError('Selecciona sesiones del mismo bono y cliente.', 422);
    const result = await scheduleTransaction(async tx => {
      await lockSchedule(tx, session.businessId);
      await requireAppointmentsEnabled(session.businessId, tx);
      const records = [];
      for (const [index, appointment] of appointments.entries()) {
        try { records.push(await saveAppointment(session, appointment, undefined, undefined, tx)); }
        catch (error) { throw new AppError(`Sesión ${index + 1} (${appointment.localStart}): ${(error as Error).message}. No se guardó ninguna cita nueva del grupo.`, 409); }
      }
      return records;
    });
    return NextResponse.json(result, { status: 201 });
  } catch (error) { return apiError(error); }
}

export const POST = withAuthorization("/api/appointments/batch", "POST", handlePOST);
