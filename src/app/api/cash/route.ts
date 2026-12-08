import { withAuthorization } from "@/lib/authorization";
import {NextRequest,NextResponse} from 'next/server';
import {z} from 'zod';
import {db} from '@/lib/db';
import {requireBankAdmin,lockBankBusiness} from '@/lib/bank-reconciliation';
import {cashSummary} from '@/lib/cash-summary';
import {apiError,AppError} from '@/lib/errors';
import {writeAudit} from '@/lib/audit';
import {dateKey} from '@/lib/bank-core';
import {fromCents,toCents} from '@/lib/money';
const day=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s=>!isNaN(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s);
async function handleGET(request:NextRequest){try{const s=await requireBankAdmin(),date=day.parse(request.nextUrl.searchParams.get('date'));const b=await db.business.findUniqueOrThrow({where:{id:s.businessId}});const summary=await cashSummary(db,s.businessId,date,b.timezone);const closings=await db.auditLog.findMany({where:{businessId:s.businessId,entity:'CASH_CLOSING',entityId:date},orderBy:{createdAt:'desc'},take:20});return NextResponse.json({...summary,closings:closings.map(c=>({id:c.id,createdAt:c.createdAt,...JSON.parse(c.dataJson??'{}')}))});}catch(e){return apiError(e);}}
async function handlePOST(request:Request){try{const s=await requireBankAdmin();const input=z.object({date:day,opening:z.number().nonnegative(),withdrawals:z.number().nonnegative(),counted:z.number().nonnegative(),notes:z.string().trim().max(2000),requestKey:z.string().uuid()}).parse(await request.json());
const result=await db.$transaction(async tx=>{await lockBankBusiness(tx,s.businessId);const b=await tx.business.findUniqueOrThrow({where:{id:s.businessId}});if(input.date>dateKey(new Date(),b.timezone))throw new AppError('No puedes cerrar un día futuro.',422);
 const old=await tx.auditLog.findMany({where:{businessId:s.businessId,entity:'CASH_CLOSING',entityId:input.date}});const replay=old.find(c=>JSON.parse(c.dataJson??'{}').requestKey===input.requestKey);if(replay)return {id:replay.id};
 const summary=await cashSummary(tx,s.businessId,input.date,b.timezone),expected=fromCents(toCents(input.opening)+toCents(summary.methods.CASH)-toCents(input.withdrawals)),difference=fromCents(toCents(input.counted)-toCents(expected));
 if((difference!==0||old.length>0)&&input.notes.length<5)throw new AppError('Explica la diferencia o el motivo del nuevo cierre.',422);
 const saved=await writeAudit(tx,{businessId:s.businessId,userId:s.userId,entity:'CASH_CLOSING',entityId:input.date,action:'CLOSE',summary:`Arqueo de caja ${input.date}`,data:{...input,expected,difference,snapshot:summary}});return {id:saved.id};});return NextResponse.json(result);}catch(e){return apiError(e);}}

export const GET = withAuthorization("/api/cash", "GET", handleGET);
export const POST = withAuthorization("/api/cash", "POST", handlePOST);
