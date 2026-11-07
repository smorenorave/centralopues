import type { Prisma } from "@/generated/prisma-client";
import { consentValidity } from "./consent-rules";
export async function bondDocuments(tx:Prisma.TransactionClient,businessId:string,customerId:string) {
 const [bonds,profile,signatures]=await Promise.all([
  tx.customerBond.findMany({where:{businessId,customerId},include:{lines:{include:{product:{include:{documentRequirements:{include:{template:true}}}}}}}}),
  tx.clinicalProfile.findUnique({where:{customerId_businessId:{customerId,businessId}}}),
  tx.consentSignature.findMany({where:{businessId,customerId},select:{id:true,versionId:true,productId:true,appointmentItemId:true,clinicalRevision:true,signedAt:true,expiresAt:true,revokedAt:true,signatureLevel:true,version:{select:{templateId:true}}},orderBy:{signedAt:'desc'}})
 ]);
 return bonds.map(b=>{
  const lines=b.lines.map(l=>({id:l.id,name:l.name,documents:l.product.documentRequirements.map(r=>{
   const candidates=signatures.filter(s=>s.productId===l.productId&&s.version.templateId===r.templateId);
   const policy={...r,signatureLevel:r.requiresSignature?r.signatureLevel:'ACKNOWLEDGEMENT'};
   const context={productId:l.productId,itemId:'FUTURE_SESSION',clinicalRevision:profile?.revision??0,now:new Date()};
   const valid=candidates.find(s=>consentValidity(policy,s,context)==='SIGNED');
   return {name:r.template.name,status:!r.template.active?'INACTIVE':r.everySession?'PER_SESSION':valid?'SIGNED':candidates[0]?consentValidity(policy,candidates[0],context):'PENDING'};
  })}));
  return {id:b.id,name:b.name,complete:lines.every(l=>l.documents.every(d=>d.status==='SIGNED')),lines};
 });
}
