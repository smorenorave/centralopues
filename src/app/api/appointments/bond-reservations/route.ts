import { withAuthorization } from "@/lib/authorization";
import {NextRequest,NextResponse} from 'next/server';
import {z} from 'zod';
import {requireSession} from '@/lib/auth';
import {db} from '@/lib/db';
import {AppError,apiError} from '@/lib/errors';
import {lockSchedule,scheduleTransaction} from '@/lib/appointments';
import {writeAudit} from '@/lib/audit';
const query=(businessId:string,bondId:string)=>({businessId,status:'SCHEDULED',items:{some:{bondLine:{bondId}}}});
async function handleGET(request:NextRequest){try{const s=await requireSession(),bondId=z.string().min(1).parse(request.nextUrl.searchParams.get('bondId'));
 if(!await db.customerBond.findFirst({where:{id:bondId,businessId:s.businessId}}))throw new AppError('Bono no encontrado.',404);
 return NextResponse.json(await db.appointment.findMany({where:query(s.businessId,bondId),select:{id:true,version:true,startsAt:true,items:{select:{name:true}}}}));
}catch(e){return apiError(e);}}
async function handlePOST(request:Request){try{const s=await requireSession();if(s.role!=='ADMIN')throw new AppError('Solo administración puede cancelar reservas en conjunto.',403);
 const input=z.object({bondId:z.string().min(1),expected:z.array(z.object({id:z.string(),version:z.number().int()}))}).parse(await request.json());
 const result=await scheduleTransaction(async tx=>{await lockSchedule(tx,s.businessId);
 if(!await tx.customerBond.findFirst({where:{id:input.bondId,businessId:s.businessId}}))throw new AppError('Bono no encontrado.',404);
 const pending=await tx.appointment.findMany({where:query(s.businessId,input.bondId)});
 if(pending.length!==input.expected.length||pending.some(a=>!input.expected.some(e=>e.id===a.id&&e.version===a.version)))throw new AppError('Las reservas cambiaron. Revisa de nuevo la lista antes de cancelar.',409);
 for(const a of pending){await tx.appointment.update({where:{id:a.id},data:{status:'CANCELLED',version:{increment:1}}});await tx.appointmentEvent.create({data:{businessId:s.businessId,appointmentId:a.id,userId:s.userId,action:'CANCELLED'}});await writeAudit(tx,{businessId:s.businessId,userId:s.userId,entity:'APPOINTMENT',entityId:a.id,action:'BOND_RESERVATIONS_CANCELLED',summary:'Cancelación confirmada de reservas pendientes del bono',data:{bondId:input.bondId}});}
 return {cancelled:pending.length};});return NextResponse.json(result);
}catch(e){return apiError(e);}}

export const GET = withAuthorization("/api/appointments/bond-reservations", "GET", handleGET);
export const POST = withAuthorization("/api/appointments/bond-reservations", "POST", handlePOST);
