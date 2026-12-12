import { withAuthorization } from "@/lib/authorization";
import { settlementSchema, appointmentCharges } from "@/lib/appointment-settlement";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { apiError, AppError } from "@/lib/errors";
import {db} from '@/lib/db';
import {appointmentInclude,serializeAppointment} from '@/lib/appointments';
async function handleGET(request:Request,context:{params:Promise<{id:string}>}){
 try{const session=await requireSession(),{id}=await context.params;if(new URL(request.url).searchParams.get("view")==="checkout"){if(session.role!=="ADMIN")throw new AppError("Acceso restringido.",403);return NextResponse.json(await appointmentCharges(db,session.businessId,id));}const a=await db.appointment.findFirst({where:{id,businessId:session.businessId},include:appointmentInclude});if(!a)throw new AppError('Cita no encontrada.',404);return NextResponse.json(serializeAppointment(a));}catch(e){return apiError(e);}
}
import { saveAppointment, transitionAppointment, archiveAppointment } from "@/lib/appointments";
async function handlePATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(), { id } = await context.params, raw = await request.json();
    if ((raw.action === "ARCHIVE" || raw.action === "RESTORE") && session.role !== "ADMIN") throw new AppError("Solo un administrador puede eliminar o recuperar citas de la agenda.", 403);
    const { version } = z.object({ version: z.number().int().positive() }).parse(raw);
    return NextResponse.json((raw.action === "ARCHIVE" || raw.action === "RESTORE") ? await archiveAppointment(session,id,version,raw.action === "RESTORE") : raw.action === "EDIT" ? await saveAppointment(session, raw, id, version) : await transitionAppointment(session, id, z.string().parse(raw.status), version, undefined, raw.settlement===undefined?undefined:settlementSchema.parse(raw.settlement)));
  } catch (e) { return apiError(e); }
}

export const GET = withAuthorization("/api/appointments/[id]", "GET", handleGET);
export const PATCH = withAuthorization("/api/appointments/[id]", "PATCH", handlePATCH);
