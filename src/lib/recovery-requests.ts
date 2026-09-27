import { decryptRecoveryCode } from "./password-reset";

export const recoveryStatusLabels: Record<string, string> = {
  PENDING: "Pendiente",
  CODE_GENERATED: "Código generado",
  USED: "Utilizado",
  EXPIRED: "Expirado",
  CANCELLED: "Cancelado",
};

export function effectiveRecoveryStatus(status: string, expiresAt: Date | null, now = new Date()) {
  return status === "CODE_GENERATED" && expiresAt && expiresAt <= now ? "EXPIRED" : status;
}

type RecoveryRecord = {
  id: string;
  codeCiphertext: string | null;
  status: string;
  generatedAt: Date | null;
  expiresAt: Date | null;
  usedAt: Date | null;
  cancelledAt: Date | null;
  failedAttempts: number;
  lockedUntil: Date | null;
  createdAt: Date;
  updatedAt: Date;
  business: { id: string; name: string; phone: string | null } | null;
  user: { id: string; name: string; email: string; phone: string | null } | null;
};

export function serializeRecoveryRequest(record: RecoveryRecord) {
  const status = effectiveRecoveryStatus(record.status, record.expiresAt);
  return {
    id: record.id,
    business: record.business,
    user: record.user,
    code: status === "CODE_GENERATED" && record.codeCiphertext ? decryptRecoveryCode(record.codeCiphertext) : null,
    status,
    statusLabel: recoveryStatusLabels[status] ?? status,
    generatedAt: record.generatedAt,
    expiresAt: record.expiresAt,
    usedAt: record.usedAt,
    cancelledAt: record.cancelledAt,
    failedAttempts: record.failedAttempts,
    lockedUntil: record.lockedUntil,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}
