import {z} from 'zod';
import type {Prisma} from '@/generated/prisma-client';
import type {Session} from './session-token';
import {AppError} from './errors';
import {clinicalAudit} from './clinical-security';
export const requirementsSchema=z.array(z.object({templateId:z.string().min(1).max(191),versionId:z.string().min(1).max(191),requiresSignature:z.boolean(),signatureLevel:z.enum(['SIMPLE','ADVANCED','QUALIFIED']),everySession:z.boolean(),validDays:z.number().int().min(1).max(3650).nullable()})).max(20);
export async function saveServiceDocuments(tx:Prisma.TransactionClient,session:Session,productId:string,raw:unknown) {
 if(session.role!=='ADMIN')throw new AppError('Solo administración puede configurar requisitos documentales.',403);
 const requirements=requirementsSchema.parse(raw),businessId=session.businessId;
 if(!await tx.product.findFirst({where:{businessId,id:productId,type:'SERVICE'}}))throw new AppError('Servicio no encontrado.',404);
 if(new Set(requirements.map(r=>r.templateId)).size!==requirements.length)throw new AppError('No repitas documentos.',422);
 for(const r of requirements) {
  const latest=await tx.documentVersion.findFirst({where:{businessId,templateId:r.templateId,template:{active:true}},orderBy:{number:'desc'}});
  if(!latest||latest.id!==r.versionId)throw new AppError('La plantilla cambió. Recarga y selecciona su versión vigente.',409);
 }
 await tx.serviceDocumentRequirement.deleteMany({where:{businessId,productId}});
 await tx.serviceDocumentRequirement.createMany({data:requirements.map(r=>({...r,everySession:false,businessId,productId}))});
 await clinicalAudit(tx,session,'SERVICE_REQUIREMENTS_CHANGED',productId);
}
