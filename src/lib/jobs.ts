import type { BackgroundJob, Prisma, PrismaClient } from "@/generated/prisma-client";
import { db } from "./db";
import { requestAccess, validateTransactionAccess } from "./request-access-context";
import { readJobAccess } from "./job-access";
import { writeAudit } from "./audit";
import { generateCatalogReport, type CatalogReportOptions } from "./catalog-report";
import { optimizeImageBuffer, readTenantMedia, removeTenantMedia, storeImage, storeReport } from "./media";

type DbClient = PrismaClient | Prisma.TransactionClient;

export type JobType = "EXPIRE_PASSWORD_RECOVERIES" | "PURGE_BUSINESS" | "PROCESS_IMAGE" | "GENERATE_CATALOG_PDF";

export async function enqueueJob(
  client: DbClient,
  input: {
    type: JobType;
    businessId?: string | null;
    payload?: unknown;
    runAt?: Date;
    maxAttempts?: number;
    idempotencyKey?: string;
  },
) {
  const data = {
    type: input.type,
    businessId: input.businessId ?? null,
    payloadJson: requestAccess.getStore() ? JSON.stringify({...((input.payload??{}) as object),_access:requestAccess.getStore()}) : input.payload === undefined ? null : JSON.stringify(input.payload),
    runAt: input.runAt ?? new Date(),
    maxAttempts: input.maxAttempts ?? 3,
    idempotencyKey: input.idempotencyKey,
  };
  if (!input.idempotencyKey) return client.backgroundJob.create({ data });
  return client.backgroundJob.upsert({
    where: { idempotencyKey: input.idempotencyKey },
    create: data,
    update: {},
  });
}

export async function claimNextJob(workerId: string): Promise<BackgroundJob | null> {
  const staleBefore = new Date(Date.now() - 15 * 60_000);
  return db.$transaction(async (tx) => {
    const candidate = await tx.backgroundJob.findFirst({
      where: {
        runAt: { lte: new Date() },
        OR: [
          { status: { in: ["PENDING", "RETRY"] } },
          { status: "RUNNING", lockedAt: { lt: staleBefore } },
        ],
      },
      orderBy: [{ runAt: "asc" }, { createdAt: "asc" }],
    });
    if (!candidate) return null;
    const claimed = await tx.backgroundJob.updateMany({
      where: {
        id: candidate.id,
        OR: [
          { status: { in: ["PENDING", "RETRY"] } },
          { status: "RUNNING", lockedAt: { lt: staleBefore } },
        ],
      },
      data: { status: "RUNNING", lockedAt: new Date(), lockedBy: workerId, attempts: { increment: 1 } },
    });
    return claimed.count === 1 ? tx.backgroundJob.findUnique({ where: { id: candidate.id } }) : null;
  }, { isolationLevel: "ReadCommitted", timeout: 10_000 });
}

export async function hardDeleteBusiness(businessId: string, cleanupQueuedJobs = false) {
  await db.$transaction(async (tx) => {
    const business = await tx.business.findUnique({ where: { id: businessId }, select: { deletedAt: true } });
    if (!business?.deletedAt) return;

    // Remove the agenda's references before the existing commercial records.
    await tx.appointment.deleteMany({ where: { businessId } });
    await tx.customerBond.deleteMany({ where: { businessId } });
    await tx.serviceBookingProfile.deleteMany({ where: { businessId } });
    await tx.scheduleSettings.deleteMany({ where: { businessId } });
    await tx.salePayment.deleteMany({ where: { businessId } });
    await tx.saleInputConsumption.deleteMany({ where: { businessId } });
    await tx.saleComboComponent.deleteMany({ where: { businessId } });
    await tx.inventoryMovement.deleteMany({ where: { businessId } });
    await tx.saleItem.deleteMany({ where: { businessId } });
    await tx.sale.deleteMany({ where: { businessId } });
    await tx.comboItem.deleteMany({ where: { businessId } });
    await tx.combo.deleteMany({ where: { businessId } });
    await tx.promotionVariant.deleteMany({ where: { businessId } });
    await tx.promotionProduct.deleteMany({ where: { businessId } });
    await tx.promotion.deleteMany({ where: { businessId } });
    await tx.productVariantInput.deleteMany({ where: { businessId } });
    await tx.productInput.deleteMany({ where: { businessId } });
    await tx.supplierProduct.deleteMany({ where: { businessId } });
    await tx.expense.deleteMany({ where: { businessId } });
    await tx.inventoryMovement.deleteMany({ where: { businessId } });
    await tx.passwordResetRequest.deleteMany({ where: { businessId } });
    await tx.dataImport.deleteMany({ where: { businessId } });
    await tx.auditLog.deleteMany({ where: { businessId } });
    await tx.supportSession.deleteMany({ where: { businessId } });
    await tx.subscription.deleteMany({ where: { businessId } });
    await tx.customer.deleteMany({ where: { businessId } });
    await tx.supplier.deleteMany({ where: { businessId } });
    await tx.productVariant.deleteMany({ where: { businessId } });
    await tx.product.deleteMany({ where: { businessId } });
    await tx.user.deleteMany({ where: { businessId } });
    if (cleanupQueuedJobs) await tx.backgroundJob.deleteMany({ where: { businessId } });
    await tx.business.delete({ where: { id: businessId } });
  }, { isolationLevel: "ReadCommitted", timeout: 60_000 });
}

type JobResult = { resultJson?: string | null; resultPath?: string | null; resultMime?: string | null; resultFilename?: string | null };

async function runJob(job: BackgroundJob): Promise<JobResult> {
  if (job.type === "EXPIRE_PASSWORD_RECOVERIES") {
    await db.passwordResetRequest.updateMany({
      where: { status: { in: ["PENDING", "CODE_GENERATED"] }, expiresAt: { lt: new Date() } },
      data: { status: "EXPIRED", codeHash: null, codeCiphertext: null },
    });
    return {};
  }
  if (job.type === "PURGE_BUSINESS") {
    const payload = job.payloadJson ? JSON.parse(job.payloadJson) as { businessId?: string } : {};
    const businessId = payload.businessId ?? job.businessId;
    if (!businessId) throw new Error("El trabajo de eliminación no tiene businessId.");
    await hardDeleteBusiness(businessId);
    return {};
  }
  if (job.type === "GENERATE_CATALOG_PDF") {
    if (!job.businessId) throw new Error("El reporte no tiene businessId.");
    const payload = job.payloadJson ? JSON.parse(job.payloadJson) as CatalogReportOptions : {};
    const report = await generateCatalogReport(job.businessId, payload);
    const resultPath = await storeReport(job.businessId, report.pdf);
    return { resultPath, resultMime: "application/pdf", resultFilename: report.filename, resultJson: JSON.stringify({ count: report.count }) };
  }
  if (job.type === "PROCESS_IMAGE") {
    if (!job.businessId) throw new Error("La imagen no tiene businessId.");
    const businessId = job.businessId;
    const payload = job.payloadJson ? JSON.parse(job.payloadJson) as { entity?: "PRODUCT" | "VARIANT" | "COMBO" | "BUSINESS"; entityId?: string; productId?: string; revision?: number; sourcePath?: string; previousPath?: string | null; userId?: string; maxDimension?: number } : {};
    if (!payload.entity || !payload.sourcePath) throw new Error("La tarea de imagen está incompleta.");
    const source = await readTenantMedia(businessId, payload.sourcePath);
    if (payload.entity === "PRODUCT") {
      if (!payload.entityId) throw new Error("La imagen de producto no tiene identificador.");
      const target = await db.product.findFirst({ where: { id: payload.entityId, businessId }, select: { active: true, imageRevision: true } });
      if (!target?.active || (payload.revision !== undefined && target.imageRevision !== payload.revision)) {
        await removeTenantMedia(businessId, payload.sourcePath);
        return { resultJson: JSON.stringify({ discarded: true }) };
      }
    }
    if (payload.entity === "VARIANT") {
      if (!payload.entityId) throw new Error("La imagen de variante no tiene identificador.");
      const target = await db.productVariant.findFirst({ where: { id: payload.entityId, businessId }, select: { active: true, imageRevision: true } });
      if (!target?.active || (payload.revision !== undefined && target.imageRevision !== payload.revision)) {
        await removeTenantMedia(businessId, payload.sourcePath);
        return { resultJson: JSON.stringify({ discarded: true }) };
      }
    }
    const image = await optimizeImageBuffer(source, payload.maxDimension ?? (payload.entity === "BUSINESS" ? 800 : 1200));
    const scope = payload.entity === "PRODUCT" || payload.entity === "VARIANT" ? "products" : payload.entity === "COMBO" ? "combos" : "business";
    const newPath = await storeImage(businessId, scope, image);
    try {
      const updatedAt = await db.$transaction(async (tx) => {
        if (payload.entity === "PRODUCT") {
          if (!payload.entityId) throw new Error("La imagen de producto no tiene identificador.");
          const entity = await tx.product.findFirst({ where: { id: payload.entityId, businessId, active: true, ...(payload.revision === undefined ? {} : { imageRevision: payload.revision }) }, select: { name: true } });
          if (!entity) {
            await removeTenantMedia(businessId, newPath);
            await removeTenantMedia(businessId, payload.sourcePath);
            return null;
          }
          await tx.product.update({ where: { id: payload.entityId }, data: { imagePath: newPath } });
          await writeAudit(tx, { businessId, userId: payload.userId, action: "UPDATE_IMAGE", entity: "PRODUCT", entityId: payload.entityId, summary: `Actualizó la imagen de ${entity.name}` });
          return (await tx.product.findUniqueOrThrow({ where: { id: payload.entityId }, select: { updatedAt: true } })).updatedAt;
        }
        if (payload.entity === "VARIANT") {
          if (!payload.entityId || !payload.productId) throw new Error("La imagen de variante no tiene identificador.");
          const entity = await tx.productVariant.findFirst({ where: { id: payload.entityId, productId: payload.productId, businessId, active: true, ...(payload.revision === undefined ? {} : { imageRevision: payload.revision }) }, include: { product: { select: { name: true } } } });
          if (!entity) { await removeTenantMedia(businessId, newPath); await removeTenantMedia(businessId, payload.sourcePath); return null; }
          await tx.productVariant.update({ where: { id: payload.entityId }, data: { imagePath: newPath } });
          await writeAudit(tx, { businessId, userId: payload.userId, action: "UPDATE_IMAGE", entity: "PRODUCT_VARIANT", entityId: payload.entityId, summary: `Actualizó la imagen de una variante de ${entity.product.name}` });
          return (await tx.productVariant.findUniqueOrThrow({ where: { id: payload.entityId }, select: { updatedAt: true } })).updatedAt;
        }
        if (payload.entity === "COMBO") {
          if (!payload.entityId) throw new Error("La imagen de combo no tiene identificador.");
          const entity = await tx.combo.findFirst({ where: { id: payload.entityId, businessId, deletedAt: null }, select: { name: true } });
          if (!entity) throw new Error("El combo ya no está disponible.");
          await tx.combo.update({ where: { id: payload.entityId }, data: { imagePath: newPath } });
          await writeAudit(tx, { businessId, userId: payload.userId, action: "UPDATE_IMAGE", entity: "COMBO", entityId: payload.entityId, summary: `Actualizó la imagen de ${entity.name}` });
          return (await tx.combo.findUniqueOrThrow({ where: { id: payload.entityId }, select: { updatedAt: true } })).updatedAt;
        }
        const entity = await tx.business.findFirst({ where: { id: businessId, active: true, deletedAt: null }, select: { name: true } });
        if (!entity) throw new Error("El negocio ya no está disponible.");
        await tx.business.update({ where: { id: businessId }, data: { logoPath: newPath } });
        await writeAudit(tx, { businessId, userId: payload.userId, action: "UPDATE_LOGO", entity: "BUSINESS", entityId: businessId, summary: `Actualizó el logo de ${entity.name}` });
        return (await tx.business.findUniqueOrThrow({ where: { id: businessId }, select: { updatedAt: true } })).updatedAt;
      }, { isolationLevel: "ReadCommitted", timeout: 20_000 });
      if (updatedAt === null) return { resultJson: JSON.stringify({ discarded: true }) };
      await removeTenantMedia(businessId, payload.previousPath);
      await removeTenantMedia(businessId, payload.sourcePath);
      const url = payload.entity === "PRODUCT" ? `/api/products/${payload.entityId}/image?v=${updatedAt.getTime()}` : payload.entity === "VARIANT" ? `/api/products/${payload.productId}/variants/${payload.entityId}/image?v=${updatedAt.getTime()}` : payload.entity === "COMBO" ? `/api/combos/${payload.entityId}/image?v=${updatedAt.getTime()}` : `/api/business/logo?v=${updatedAt.getTime()}`;
      return { resultJson: JSON.stringify({ imageUrl: url, logoUrl: url }) };
    } catch (error) {
      await removeTenantMedia(businessId, newPath);
      throw error;
    }
  }
  throw new Error(`Tipo de trabajo no soportado: ${job.type}`);
}

async function executeClaimedJob(job: BackgroundJob, retryOnFailure: boolean) {
  try {
    const access=readJobAccess(job.payloadJson);
    if(access) await db.$transaction(tx=>validateTransactionAccess(tx,access));
    const result = access ? await requestAccess.run(access,()=>runJob(job)) : await runJob(job);
    await db.backgroundJob.update({
      where: { id: job.id },
      data: { status: "COMPLETED", completedAt: new Date(), lockedAt: null, lockedBy: null, lastError: null, ...result },
    });
  } catch (error) {
    const message = (error instanceof Error ? error.message : "Error desconocido").slice(0, 2_000);
    const failed = !retryOnFailure || job.attempts >= job.maxAttempts;
    const delayMinutes = [1, 5, 30][Math.min(job.attempts - 1, 2)];
    await db.backgroundJob.update({
      where: { id: job.id },
      data: {
        status: failed ? "FAILED" : "RETRY",
        failedAt: failed ? new Date() : null,
        runAt: failed ? job.runAt : new Date(Date.now() + delayMinutes * 60_000),
        lockedAt: null,
        lockedBy: null,
        lastError: message,
      },
    });
    console.error(`[jobs] ${job.id} ${job.type}: ${message}`);
  }
}

export async function processJobNow(jobId: string, workerId = `api:${process.pid}`) {
  const claimed = await db.backgroundJob.updateMany({
    where: { id: jobId, status: { in: ["PENDING", "RETRY"] } },
    data: { status: "RUNNING", lockedAt: new Date(), lockedBy: workerId, attempts: { increment: 1 } },
  });
  if (claimed.count === 1) {
    const job = await db.backgroundJob.findUniqueOrThrow({ where: { id: jobId } });
    await executeClaimedJob(job, false);
  }
  return db.backgroundJob.findUniqueOrThrow({ where: { id: jobId } });
}

export async function processNextJob(workerId: string) {
  const job = await claimNextJob(workerId);
  if (!job) return false;
  await executeClaimedJob(job, true);
  return true;
}
