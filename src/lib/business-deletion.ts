import { db } from "./db";
import { AppError } from "./errors";
import { enqueueJob, hardDeleteBusiness } from "./jobs";
import { writePlatformAudit } from "./platform-audit";

export async function softDeleteBusiness(input: { businessId: string; platformAdminId: string; confirmationName: string }) {
  const existing = await db.business.findFirst({ where: { id: input.businessId, deletedAt: null }, select: { id: true, name: true } });
  if (!existing) throw new AppError("Negocio no encontrado o ya eliminado.", 404, "BUSINESS_NOT_FOUND");
  if (input.confirmationName !== existing.name) {
    throw new AppError("El nombre escrito no coincide con el negocio.", 422, "CONFIRMATION_MISMATCH");
  }

  const deletedAt = new Date();
  const purgeAt = new Date(deletedAt.getTime() + 30 * 24 * 60 * 60_000);
  await db.$transaction(async (tx) => {
    await tx.business.update({
      where: { id: input.businessId },
      data: { active: false, status: "DELETED", deletedAt, deletedByAdminId: input.platformAdminId, deletionType: "SOFT" },
    });
    await tx.supportSession.updateMany({
      where: { businessId: input.businessId, status: "ACTIVE" },
      data: { status: "ENDED", endedAt: deletedAt },
    });
    await tx.passwordResetRequest.updateMany({
      where: { businessId: input.businessId, status: { in: ["PENDING", "CODE_GENERATED"] } },
      data: { status: "CANCELLED", cancelledAt: deletedAt, codeHash: null, codeCiphertext: null },
    });
    await writePlatformAudit(tx, {
      platformAdminId: input.platformAdminId,
      businessId: input.businessId,
      action: "SOFT_DELETE",
      entity: "BUSINESS",
      entityId: input.businessId,
      summary: `Eliminó lógicamente el negocio ${existing.name}`,
      data: { businessName: existing.name, deletedAt, purgeScheduledAt: purgeAt, deletionType: "SOFT" },
    });
    await enqueueJob(tx, {
      type: "PURGE_BUSINESS",
      businessId: input.businessId,
      payload: { businessId: input.businessId, businessName: existing.name },
      runAt: purgeAt,
      maxAttempts: 5,
      idempotencyKey: `purge-business:${input.businessId}`,
    });
  }, { isolationLevel: "ReadCommitted", timeout: 20_000 });

  return { businessId: input.businessId, name: existing.name, deletedAt, purgeAt };
}

export async function restoreBusiness(input: { businessId: string; platformAdminId: string; confirmationName: string }) {
  const existing = await db.business.findFirst({ where: { id: input.businessId, deletedAt: { not: null } }, select: { id: true, name: true } });
  if (!existing) throw new AppError("El negocio no está eliminado o ya no existe.", 404, "BUSINESS_NOT_DELETED");
  if (input.confirmationName !== existing.name) throw new AppError("El nombre escrito no coincide con el negocio.", 422, "CONFIRMATION_MISMATCH");
  await db.$transaction(async (tx) => {
    await tx.business.update({ where: { id: existing.id }, data: { active: true, status: "ACTIVE", deletedAt: null, deletedByAdminId: null, deletionType: null } });
    await tx.backgroundJob.deleteMany({ where: { businessId: existing.id, type: "PURGE_BUSINESS", status: { in: ["PENDING", "RETRY", "CANCELLED"] } } });
    await writePlatformAudit(tx, { platformAdminId: input.platformAdminId, businessId: existing.id, action: "RESTORE", entity: "BUSINESS", entityId: existing.id, summary: `Restauró el negocio ${existing.name}`, data: { restorationType: "SOFT_DELETE_ROLLBACK" } });
  }, { isolationLevel: "ReadCommitted", timeout: 20_000 });
  return existing;
}

export async function purgeBusinessNow(input: { businessId: string; platformAdminId: string; confirmationName: string }) {
  const existing = await db.business.findFirst({ where: { id: input.businessId, deletedAt: { not: null } }, select: { id: true, name: true } });
  if (!existing) throw new AppError("El negocio no está eliminado o ya no existe.", 404, "BUSINESS_NOT_DELETED");
  if (input.confirmationName !== existing.name) throw new AppError("El nombre escrito no coincide con el negocio.", 422, "CONFIRMATION_MISMATCH");
  const audit = await writePlatformAudit(db, { platformAdminId: input.platformAdminId, businessId: existing.id, action: "HARD_DELETE_STARTED", entity: "BUSINESS", entityId: existing.id, summary: `Inició la eliminación definitiva de ${existing.name}`, data: { businessName: existing.name, deletionType: "HARD" } });
  await hardDeleteBusiness(existing.id, true);
  await db.platformAdminAuditLog.update({ where: { id: audit.id }, data: { action: "HARD_DELETE", summary: `Eliminó definitivamente el negocio ${existing.name}` } });
  return existing;
}
