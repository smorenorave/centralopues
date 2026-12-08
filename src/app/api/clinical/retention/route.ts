import { withAuthorization } from "@/lib/authorization";
import {NextRequest,NextResponse} from 'next/server';
import {z} from 'zod';
import {requireSession} from '@/lib/auth';
import {db} from '@/lib/db';
import {AppError,apiError} from '@/lib/errors';
import {clinicalAudit,clinicalPermission} from '@/lib/clinical-security';
import {retentionStatus} from '@/lib/clinical-retention';
import {lockSchedule,scheduleTransaction} from '@/lib/appointments';
const command=z.discriminatedUnion('action',[
 z.object({action:z.literal('POLICY'),region:z.string().trim().min(3).max(100),centerType:z.enum(['NON_MEDICAL','HEALTHCARE','MIXED']),retentionDays:z.number().int().min(1).max(36500),legalBasis:z.string().trim().min(30).max(4000),legallyReviewed:z.literal(true)}),
 z.object({action:z.literal('HOLD'),customerId:z.string().min(1),active:z.boolean()}),
 z.object({action:z.literal('PURGE'),customerId:z.string().min(1),confirmation:z.literal('ELIMINAR DOCUMENTACIÓN CLÍNICA')})
]);
async function handleGET(request:NextRequest){try{
 const s=await requireSession();if(s.role!=='ADMIN')throw new AppError('Solo administración.',403);
 const customerId=request.nextUrl.searchParams.get('customerId');
 if(customerId){await clinicalPermission(s,'canRead');await clinicalAudit(db,s,'RETENTION_REVIEW',customerId);return NextResponse.json(await retentionStatus(db,s.businessId,customerId),{headers:{'Cache-Control':'no-store, private'}});}
 return NextResponse.json(await db.clinicalGovernance.findUnique({where:{businessId:s.businessId}}),{headers:{'Cache-Control':'no-store, private'}});
}catch(e){return apiError(e);}}
async function handlePOST(request:NextRequest){try{
 const s=await requireSession();if(s.role!=='ADMIN')throw new AppError('Solo administración.',403);
 const origin=request.headers.get('origin');if(origin&&new URL(origin).host!==request.headers.get('host'))throw new AppError('Origen no permitido.',403);
 const input=command.parse(await request.json());
 return NextResponse.json(await scheduleTransaction(async tx=>{
  await lockSchedule(tx,s.businessId);
  if(input.action==='POLICY'){
   if(input.centerType!=='NON_MEDICAL'&&input.retentionDays<1827)throw new AppError('Para centros sanitarios o mixtos configura al menos cinco años completos y revisa los plazos autonómicos.',422);
   const data={region:input.region,centerType:input.centerType,retentionDays:input.retentionDays,legalBasis:input.legalBasis,approvedAt:new Date(),approvedBy:s.userId};
   await tx.clinicalGovernance.upsert({where:{businessId:s.businessId},create:{businessId:s.businessId,...data},update:data});await clinicalAudit(tx,s,'RETENTION_POLICY_APPROVED',s.businessId);return {ok:true};
  }
  await clinicalPermission(s,'canWrite',tx);
  const status=await retentionStatus(tx,s.businessId,input.customerId);
  if(input.action==='HOLD'){
   await tx.clinicalHold.upsert({where:{customerId_businessId:{customerId:input.customerId,businessId:s.businessId}},create:{businessId:s.businessId,customerId:input.customerId,active:input.active},update:{active:input.active}});await clinicalAudit(tx,s,input.active?'RETENTION_HOLD_SET':'RETENTION_HOLD_RELEASED',input.customerId);return {ok:true};
  }
  if(!status.eligible)throw new AppError('No se puede eliminar: falta política validada, no ha vencido el plazo, hay atención pendiente o existe una retención legal.',409);
  const where={businessId:s.businessId,customerId:input.customerId};
  const signatures=await tx.consentSignature.findMany({where,select:{id:true,sha256:true}});
  const procedures=await tx.procedureRecord.findMany({where,select:{id:true}});
  await tx.clinicalPhoto.deleteMany({where});
  await tx.consentUse.deleteMany({where:{businessId:s.businessId,OR:[{procedureId:{in:procedures.map(p=>p.id)}},{signatureId:{in:signatures.map(p=>p.id)}}]}});
  await tx.procedureRecord.deleteMany({where});await tx.consentSignature.deleteMany({where});await tx.clinicalProfile.deleteMany({where});
  await tx.auditLog.deleteMany({where:{businessId:s.businessId,OR:[{entityId:input.customerId,action:'CLINICAL_PROFILE_PREVIOUS_VERSION'},{entityId:{in:signatures.map(p=>p.id)},action:'CONSENT_REVOKED'}]}});
  await tx.auditLog.create({data:{businessId:s.businessId,userId:s.userId,entity:'CLINICAL',entityId:input.customerId,action:'CLINICAL_RETENTION_PURGE',summary:'Eliminación por política de conservación validada',dataJson:JSON.stringify({policyDays:status.policy?.retentionDays,counts:status.counts,documentHashes:signatures.map(p=>p.sha256)})}});
  return {ok:true,backupNotice:'La eliminación debe propagarse a las copias conforme a su ciclo de conservación. Los datos comerciales se conservan según su política propia.'};
 }));
}catch(e){return apiError(e);}}

export const GET = withAuthorization("/api/clinical/retention", "GET", handleGET);
export const POST = withAuthorization("/api/clinical/retention", "POST", handlePOST);
