import type { Prisma } from "@/generated/prisma-client";
import type { Session } from "./session-token";
import { db } from "./db";
import { AppError } from "./errors";
import { consentAlert, consentMatchesScope, consentValidity } from "./consent-rules";
import { clinicalAudit, clinicalPermission, seal, verifyStoredSignature } from "./clinical-security";

export async function appointmentDocuments(tx: Prisma.TransactionClient, businessId: string, appointmentId: string) {
  const appointment = await tx.appointment.findFirst({ where: { businessId, id: appointmentId }, include: { items: true } });
  if (!appointment) throw new AppError("Cita no encontrada.", 404);
  const profile = await tx.clinicalProfile.findUnique({ where: { customerId_businessId: { customerId: appointment.customerId, businessId } } });
  const requirements = await tx.serviceDocumentRequirement.findMany({ where: { businessId, productId: { in: appointment.items.map(i => i.productId) } }, include: { template: true, version: { select: { number: true, sha256: true } } } });
  const signatures = await tx.consentSignature.findMany({ where: { businessId, customerId: appointment.customerId, productId: { in: appointment.items.map(i => i.productId) } }, select: { id: true, versionId: true, productId: true, appointmentItemId: true, bondLineId: true, clinicalRevision: true, signedAt: true, expiresAt: true, revokedAt: true, signatureLevel: true, version: { select: { templateId: true } } }, orderBy: { signedAt: "desc" } });
  const procedures = await tx.procedureRecord.findMany({ where: { businessId, appointmentId }, select: { id: true, appointmentItemId: true, completedAt: true } });
  const items = appointment.items.map(item => {
    const documents = requirements.filter(r => r.productId === item.productId).map(r => {
      const context = { productId: item.productId, itemId: item.id, bondLineId: item.bondLineId, clinicalRevision: profile?.revision ?? 0, now: new Date() };
      const policy = { ...r, signatureLevel: r.requiresSignature ? r.signatureLevel : "ACKNOWLEDGEMENT" };
      const candidates = signatures.filter(s => s.version.templateId === r.templateId && consentMatchesScope(s, context));
      const valid = candidates.find(s => consentValidity(policy, s, context) === "SIGNED");
      return { requirementId: r.id, versionId: r.versionId, number: r.version.number, sha256: r.version.sha256, name: r.template.name, category: r.template.category, requiresSignature: r.requiresSignature, signatureLevel: policy.signatureLevel, active: r.template.active, status: !r.template.active ? "INACTIVE" : valid ? "SIGNED" : candidates.length ? consentValidity(policy, candidates[0], context) : "PENDING", signatureId: valid?.id ?? null };
    });
    return { id: item.id, name: item.name, productId: item.productId, bondLineId: item.bondLineId, procedure: procedures.find(p => p.appointmentItemId === item.id) ?? null, documents, complete: documents.every(d => d.status === "SIGNED") };
  });
  return { appointment, clinicalRevision: profile?.revision ?? 0, items, complete: items.every(i => i.complete) };
}

export async function assertAppointmentDocuments(tx: Prisma.TransactionClient, session: Session, appointmentId: string, completeAll: boolean) {
  const state = await appointmentDocuments(tx, session.businessId, appointmentId);
  if (completeAll && !state.complete) throw new AppError(consentAlert, 409, "CONSENT_REQUIRED");
  if (!completeAll && !state.items.some(i => i.complete && i.procedure && !i.procedure.completedAt)) throw new AppError(consentAlert, 409, "CONSENT_REQUIRED");
  return state;
}

export async function startProcedure(tx: Prisma.TransactionClient, session: Session, appointmentId: string, itemId: string, checkPermission = true) {
  if (checkPermission) await clinicalPermission(session, "canWrite", tx);
  const state = await appointmentDocuments(tx, session.businessId, appointmentId);
  if (!["SCHEDULED", "IN_PROGRESS", "PAUSED"].includes(state.appointment.status)) throw new AppError("La cita no admite procedimientos.", 409);
  if (state.appointment.professionalId && state.appointment.professionalId !== session.userId && session.role !== "ADMIN") throw new AppError("La atención corresponde a otro profesional.", 403);
  const item = state.items.find(i => i.id === itemId);
  if (!item) throw new AppError("Procedimiento no encontrado.", 404);
  if (!item.complete) throw new AppError(consentAlert, 409, "CONSENT_REQUIRED");
  if (item.documents.length && !checkPermission) await clinicalPermission(session, "canWrite", tx);
  for (const document of item.documents) {
    const signature = await tx.consentSignature.findFirst({where:{businessId:session.businessId,id:document.signatureId!}});
    if(!signature || !verifyStoredSignature(signature)) throw new AppError("La integridad del consentimiento no se puede verificar. No inicies el procedimiento.",409);
  }
  if (item.procedure) return item.procedure;
  const procedure = await tx.procedureRecord.create({ data: { businessId: session.businessId, customerId: state.appointment.customerId, appointmentId, appointmentItemId: itemId, productId: item.productId, bondLineId: item.bondLineId, professionalId: session.userId } });
  for (const d of item.documents) if (d.signatureId) await tx.consentUse.create({ data: { businessId: session.businessId, procedureId: procedure.id, signatureId: d.signatureId } });
  await clinicalAudit(tx, session, "PROCEDURE_STARTED", procedure.id);
  return procedure;
}
export async function finishProcedure(tx: Prisma.TransactionClient, session: Session, appointmentId: string, itemId: string, notes: string) {
  await clinicalPermission(session, "canWrite", tx);
  const p = await tx.procedureRecord.findFirst({ where: { businessId: session.businessId, appointmentId, appointmentItemId: itemId, completedAt: null, appointment: { status: { in: ["IN_PROGRESS", "PAUSED"] } } } });
  if (!p || (p.professionalId !== session.userId && session.role !== "ADMIN")) throw new AppError("Procedimiento no disponible.", 409);
  await tx.procedureRecord.update({ where: { id: p.id }, data: { completedAt: new Date(), encryptedNotes: seal(notes, session.businessId) } });
  await clinicalAudit(tx, session, "PROCEDURE_COMPLETED", p.id);
}
export { db };
