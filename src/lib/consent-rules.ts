export type ConsentPolicy = { versionId: string; everySession: boolean; validDays: number | null; signatureLevel: string };
export type ConsentEvidence = { versionId: string; productId: string; appointmentItemId: string; clinicalRevision: number; signedAt: Date; expiresAt: Date | null; revokedAt: Date | null; signatureLevel: string };
export function consentValidity(policy: ConsentPolicy, evidence: ConsentEvidence, context: { productId: string; itemId: string; clinicalRevision: number; now: Date }): string {
  if (evidence.revokedAt) return "REVOKED";
  if (evidence.versionId !== policy.versionId || evidence.clinicalRevision !== context.clinicalRevision) return "RENEWAL";
  // A valid consent belongs to the customer and service, including legacy per-session policies.
  if (evidence.productId !== context.productId) return "PENDING";
  if (evidence.signatureLevel !== policy.signatureLevel) return "RENEWAL";
  const policyExpiry = policy.validDays == null ? Infinity : evidence.signedAt.getTime() + policy.validDays * 86400000;
  if (Math.min(policyExpiry, evidence.expiresAt?.getTime() ?? Infinity) <= context.now.getTime()) return "EXPIRED";
  return "SIGNED";
}
export const consentAlert = "Este tratamiento requiere un consentimiento informado válido. Solicite la revisión y firma del documento antes de iniciar el procedimiento.";
