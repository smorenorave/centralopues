import type {Prisma} from '@/generated/prisma-client';
import {AppError} from './errors';
export async function retentionStatus(tx:Prisma.TransactionClient,businessId:string,customerId:string,now=new Date()) {
 if(!await tx.customer.count({where:{businessId,id:customerId}}))throw new AppError('Cliente no encontrado.',404);
 const [policy,hold,procedure,signature,profile,photo,open]=await Promise.all([
  tx.clinicalGovernance.findUnique({where:{businessId}}),tx.clinicalHold.findUnique({where:{customerId_businessId:{customerId,businessId}}}),
  tx.procedureRecord.aggregate({where:{businessId,customerId},_max:{completedAt:true,startedAt:true},_count:true}),
  tx.consentSignature.aggregate({where:{businessId,customerId},_max:{signedAt:true},_count:true}),
  tx.clinicalProfile.findUnique({where:{customerId_businessId:{customerId,businessId}},select:{updatedAt:true}}),
  tx.clinicalPhoto.aggregate({where:{businessId,customerId},_max:{createdAt:true}}),
  tx.appointment.count({where:{businessId,customerId,status:{in:['SCHEDULED','IN_PROGRESS','PAUSED']}}})
 ]);
 const dates=[procedure._max.completedAt,procedure._max.startedAt,signature._max.signedAt,profile?.updatedAt,photo._max.createdAt].filter((d):d is Date=>!!d);
 const anchor=dates.length?new Date(Math.max(...dates.map(d=>d.getTime()))):null;
 const eligibleAt=policy&&anchor?new Date(anchor.getTime()+policy.retentionDays*86400000):null;
 const activeProcedure=await tx.procedureRecord.count({where:{businessId,customerId,completedAt:null}});
 return {policy,legalHold:hold?.active??false,anchor,eligibleAt,eligible:!!eligibleAt&&eligibleAt<=now&&!hold?.active&&!open&&!activeProcedure,openAppointments:open,activeProcedures:activeProcedure,counts:{procedures:procedure._count,signatures:signature._count}};
}
