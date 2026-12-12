import { withAuthorization } from "@/lib/authorization";
import { NextRequest, NextResponse } from "next/server";
import sharp from "sharp";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { apiError, AppError } from "@/lib/errors";
import { clinicalAudit, clinicalPermission, digest, seal, unseal, verifyStoredSignature } from "@/lib/clinical-security";
import { consentValidity } from "@/lib/consent-rules";
import { lockSchedule, scheduleTransaction } from "@/lib/appointments";
async function handlePOST(request: NextRequest) {
 try {
  const session = await requireSession(), businessId = session.businessId;
  if (request.headers.get("origin") && new URL(request.headers.get("origin")!).host !== request.headers.get("host")) throw new AppError("Origen no permitido.", 403);
  await clinicalPermission(session, "canWrite");
  if (Number(request.headers.get('content-length')) > 12_000_000) throw new AppError("Imagen demasiado grande.", 413);
  const form = await request.formData(), file = form.get('file'), procedureId = form.get('procedureId')?.toString();
  if (!(file instanceof File) || file.size > 10_000_000 || !procedureId) throw new AppError("Selecciona un procedimiento y una imagen de hasta 10 MB.", 422);
  // Decode and re-encode: strips EXIF/GPS and rejects arbitrary file content.
  const image = await sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 20_000_000 }).rotate().resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer();
  await scheduleTransaction(async tx => {
   await lockSchedule(tx, businessId); await clinicalPermission(session, 'canWrite', tx);
   const p = await tx.procedureRecord.findFirst({ where: { businessId, id: procedureId } });
   if (!p) throw new AppError('Procedimiento no encontrado.',404);
   const profile = await tx.clinicalProfile.findUnique({ where: { customerId_businessId: { customerId:p.customerId, businessId } } });
   const requirements = await tx.serviceDocumentRequirement.findMany({ where: { businessId, productId:p.productId, requiresSignature:true, template:{category:'PHOTO',active:true} } });
   const signatures = await tx.consentSignature.findMany({ where: { businessId, customerId:p.customerId, productId:p.productId, versionId:{in:requirements.map(r=>r.versionId)} } });
   const authorization = signatures.find(s=>requirements.some(r=>consentValidity(r,s,{productId:p.productId,itemId:p.appointmentItemId,bondLineId:p.bondLineId,clinicalRevision:profile?.revision??0,now:new Date()})==='SIGNED'));
   if (!authorization) throw new AppError('Se requiere autorización específica y vigente para fotografías de seguimiento.',409);
   if (!verifyStoredSignature(authorization)) throw new AppError('No se puede verificar la integridad de la autorización de imagen.',409);
   const photo = await tx.clinicalPhoto.create({data:{businessId,customerId:p.customerId,procedureId:p.id,signatureId:authorization.id,encryptedImage:seal(image,businessId),sha256:digest(image)}});
   await clinicalAudit(tx,session,'CLINICAL_PHOTO_ADDED',photo.id);
  });
  return NextResponse.json({ok:true});
 } catch(e) { return apiError(e); }
}
async function handleGET(request:NextRequest) {
 try {
  const session=await requireSession(); await clinicalPermission(session,'canRead');
  const q=request.nextUrl.searchParams;
  if(q.get('id')) {
   const photo=await db.clinicalPhoto.findFirst({where:{businessId:session.businessId,id:q.get('id')!}});
   if(!photo)throw new AppError('Imagen no encontrada.',404);
   await clinicalAudit(db,session,'CLINICAL_PHOTO_READ',photo.id);
   const image=unseal(photo.encryptedImage,session.businessId);
   if(digest(image)!==photo.sha256)throw new AppError('Integridad no verificable.',409);
   return new NextResponse(new Uint8Array(image),{headers:{'Content-Type':'image/jpeg','Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff'}});
  }
  const customerId=q.get('customerId'); if(!customerId)throw new AppError('Indica el cliente.',422);
  await clinicalAudit(db,session,'CLINICAL_PHOTOS_LISTED',customerId);
  return NextResponse.json(await db.clinicalPhoto.findMany({where:{businessId:session.businessId,customerId},select:{id:true,createdAt:true,procedureId:true,signatureId:true},orderBy:{createdAt:'desc'},take:200}),{headers:{'Cache-Control':'no-store, private'}});
 }catch(e){return apiError(e);}
}

export const POST = withAuthorization("/api/clinical/photos", "POST", handlePOST);
export const GET = withAuthorization("/api/clinical/photos", "GET", handleGET);
