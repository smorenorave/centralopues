import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from "node:crypto";
import type { Prisma } from "@/generated/prisma-client";
import type { Session } from "./session-token";
import { AppError } from "./errors";
import { db } from "./db";
import { writeAudit } from "./audit";

function key() {
  const raw = process.env.CLINICAL_ENCRYPTION_KEY;
  if (!raw || !/^[a-f0-9]{64}$/i.test(raw)) throw new AppError("Configura CLINICAL_ENCRYPTION_KEY (32 bytes hexadecimales) antes de usar datos clínicos.", 503);
  return Buffer.from(raw, "hex");
}
export function seal(data: Buffer | string, businessId: string) {
  const iv = randomBytes(12), cipher = createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(Buffer.from(businessId));
  const encrypted = Buffer.concat([cipher.update(data), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]);
}
export function unseal(data: Uint8Array, businessId: string) {
  const b = Buffer.from(data), cipher = createDecipheriv("aes-256-gcm", key(), b.subarray(0, 12));
  cipher.setAAD(Buffer.from(businessId)); cipher.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([cipher.update(b.subarray(28)), cipher.final()]);
}
export const digest = (data: Buffer | string) => createHash("sha256").update(data).digest("hex");
export const evidenceMac = (data: string) => createHmac("sha256", key()).update("consent-evidence-v1:").update(data).digest("hex");
export function verifyStoredSignature(s: { id:string; businessId:string; customerId:string; productId:string; appointmentId:string; appointmentItemId:string; bondLineId:string|null; professionalId:string; versionId:string; clinicalRevision:number; signatureLevel:string; signedAt:Date; expiresAt:Date|null; encryptedPdf:Uint8Array; encryptedEvidence:Uint8Array; sha256:string; evidenceMac:string }) {
  const pdf=unseal(s.encryptedPdf,s.businessId),raw=unseal(s.encryptedEvidence,s.businessId).toString();
  if(digest(pdf)!==s.sha256||evidenceMac(raw)!==s.evidenceMac)return false;
  const e=JSON.parse(raw);
  return e.signatureId===s.id&&e.businessId===s.businessId&&e.customerId===s.customerId&&e.productId===s.productId&&e.appointmentId===s.appointmentId&&e.itemId===s.appointmentItemId&&e.bondLineId===s.bondLineId&&e.professionalId===s.professionalId&&e.versionId===s.versionId&&e.clinicalRevision===s.clinicalRevision&&e.signatureLevel===s.signatureLevel&&e.signedAt===s.signedAt.toISOString()&&e.expiresAt===(s.expiresAt?.toISOString()??null);
}
export async function clinicalPermission(session: Session, permission: "canRead" | "canWrite" | "canSign" | "canDownload", tx: Prisma.TransactionClient = db) {
  const access = await tx.clinicalAccess.findUnique({ where: { userId_businessId: { userId: session.userId, businessId: session.businessId } } });
  // Administration alone never grants access to health information.
  if (!access?.[permission]) throw new AppError("Necesitas autorización expresa para acceder a esta información clínica.", 403);
}
export function clinicalAudit(tx: Prisma.TransactionClient, session: Session, action: string, id: string) {
  return writeAudit(tx, { businessId: session.businessId, userId: session.userId, action, entity: "CLINICAL", entityId: id, summary: action });
}
