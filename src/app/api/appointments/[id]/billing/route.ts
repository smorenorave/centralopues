import { withAuthorization } from "@/lib/authorization";
import { readRegisterReceipt } from "@/lib/read-register-receipt";
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { apiError, AppError } from '@/lib/errors';
import { billAppointment } from '@/lib/appointment-billing';
import { lockSchedule, scheduleTransaction } from '@/lib/appointments';
type Context={params:Promise<{id:string}>};
async function handleGET(_:Request,context:Context){
 try{const session=await requireSession(),{id}=await context.params;
 const a=await db.appointment.findFirst({where:{id,businessId:session.businessId},select:{sale:{include:{payments:true}},total:true,items:{select:{bondLineId:true}}}});
 if(!a)throw new AppError('Cita no encontrada.',404);
 return NextResponse.json({sale:a.sale,hasServices:a.items.some(i=>!i.bondLineId),total:Number(a.total)});
 }catch(e){return apiError(e);}
}
async function handlePOST(request:Request,context:Context){
 try{const session=await requireSession(),{id}=await context.params;
 if(session.role!=='ADMIN')throw new AppError('Solo administración puede preparar anticipos o vincular ventas.',403);
 const input=z.object({version:z.number().int(),saleId:z.string().min(1).optional()}).parse(await request.json());
 const result=await scheduleTransaction(async tx=>{await lockSchedule(tx,session.businessId);
 const a=await tx.appointment.findFirst({where:{id,businessId:session.businessId}});
 if(!a)throw new AppError('Cita no encontrada.',404);
 if(!['SCHEDULED','IN_PROGRESS','PAUSED'].includes(a.status))throw new AppError('Esta cita no permite preparar una venta.',409);
 if(a.version!==input.version)throw new AppError('La cita cambió. Actualiza antes de facturar.',409);
 const saleId=await billAppointment(tx,session,id,input.saleId);return {saleId,receipt:saleId?await readRegisterReceipt(tx,session.businessId,saleId,0):null};});
 return NextResponse.json(result);
 }catch(e){return apiError(e);}
}

export const GET = withAuthorization("/api/appointments/[id]/billing", "GET", handleGET);
export const POST = withAuthorization("/api/appointments/[id]/billing", "POST", handlePOST);
