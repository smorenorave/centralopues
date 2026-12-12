export type ConsentPolicy = { versionId: string; everySession: boolean; validDays: number | null; signatureLevel: string };
export type ConsentEvidence = { versionId: string; productId: string; appointmentItemId: string; bondLineId: string | null; clinicalRevision: number; signedAt: Date; expiresAt: Date | null; revokedAt: Date | null; signatureLevel: string };
type ConsentScope = { productId: string; itemId: string; bondLineId: string | null };
export function consentMatchesScope(evidence: Pick<ConsentEvidence, "productId" | "appointmentItemId" | "bondLineId">, context: ConsentScope): boolean {
  if (evidence.productId !== context.productId) return false;
  // Each purchased bond has its own service lines. Independent services are signed per appointment item.
  if (context.bondLineId) return evidence.bondLineId === context.bondLineId;
  return evidence.bondLineId === null && evidence.appointmentItemId === context.itemId;
}
export function consentValidity(policy: ConsentPolicy, evidence: ConsentEvidence, context: ConsentScope & { clinicalRevision: number; now: Date }): string {
  if (!consentMatchesScope(evidence, context)) return "PENDING";
  if (evidence.revokedAt) return "REVOKED";
  if (evidence.versionId !== policy.versionId || evidence.clinicalRevision !== context.clinicalRevision) return "RENEWAL";
  if (evidence.signatureLevel !== policy.signatureLevel) return "RENEWAL";
  const policyExpiry = policy.validDays == null ? Infinity : evidence.signedAt.getTime() + policy.validDays * 86400000;
  if (Math.min(policyExpiry, evidence.expiresAt?.getTime() ?? Infinity) <= context.now.getTime()) return "EXPIRED";
  return "SIGNED";
}
export const consentAlert = "Este tratamiento requiere un consentimiento informado válido. Solicite la revisión y firma del documento antes de iniciar el procedimiento.";
