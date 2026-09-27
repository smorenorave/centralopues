import assert from "node:assert/strict";
import { File } from "node:buffer";
import test from "node:test";
import sharp from "sharp";
import { db } from "../src/lib/db";
import { enqueueJob, processNextJob } from "../src/lib/jobs";
import { readTenantMedia, removeTenantMedia, storePendingImage } from "../src/lib/media";

async function finishJob(jobId: string) {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const job = await db.backgroundJob.findUniqueOrThrow({ where: { id: jobId } });
    if (job.status === "COMPLETED" || job.status === "FAILED") return job;
    await processNextJob(`test-worker-${crypto.randomUUID()}`);
  }
  throw new Error(`La tarea ${jobId} no terminó durante la prueba.`);
}

test("el worker procesa imágenes y guarda el resultado dentro del negocio", async () => {
  const suffix = crypto.randomUUID();
  const business = await db.business.create({ data: { name: `Cola imagen ${suffix}` } });
  const product = await db.product.create({ data: { businessId: business.id, sku: `IMG-${suffix}`, name: "Producto con imagen", price: 1000 } });
  let resultPath: string | null = null;
  let sourcePath: string | null = null;
  try {
    const png = await sharp({ create: { width: 320, height: 180, channels: 3, background: "#126b5a" } }).png().toBuffer();
    sourcePath = await storePendingImage(business.id, new File([png], "producto.png", { type: "image/png" }) as unknown as globalThis.File);
    const queued = await enqueueJob(db, { type: "PROCESS_IMAGE", businessId: business.id, payload: { entity: "PRODUCT", entityId: product.id, sourcePath } });
    const completed = await finishJob(queued.id);
    assert.equal(completed.status, "COMPLETED");
    resultPath = (await db.product.findUniqueOrThrow({ where: { id: product.id } })).imagePath;
    assert.ok(resultPath);
    assert.equal((await sharp(await readTenantMedia(business.id, resultPath)).metadata()).format, "webp");
  } finally {
    await removeTenantMedia(business.id, resultPath);
    await removeTenantMedia(business.id, sourcePath);
    await db.backgroundJob.deleteMany({ where: { businessId: business.id } });
    await db.product.deleteMany({ where: { businessId: business.id } });
    await db.business.delete({ where: { id: business.id } });
  }
});

test("el worker genera un PDF descargable y aislado por negocio", async () => {
  const suffix = crypto.randomUUID();
  const business = await db.business.create({ data: { name: `Cola reporte ${suffix}` } });
  let resultPath: string | null = null;
  try {
    await db.product.create({ data: { businessId: business.id, sku: `PDF-${suffix}`, name: "Producto del reporte", price: 25000, stock: 2 } });
    const queued = await enqueueJob(db, { type: "GENERATE_CATALOG_PDF", businessId: business.id, payload: { includeOutOfStock: true, sort: "name" } });
    const completed = await finishJob(queued.id);
    assert.equal(completed.status, "COMPLETED");
    resultPath = completed.resultPath;
    assert.equal(completed.resultMime, "application/pdf");
    assert.ok(resultPath);
    assert.equal((await readTenantMedia(business.id, resultPath)).subarray(0, 4).toString(), "%PDF");
  } finally {
    await removeTenantMedia(business.id, resultPath);
    await db.backgroundJob.deleteMany({ where: { businessId: business.id } });
    await db.product.deleteMany({ where: { businessId: business.id } });
    await db.business.delete({ where: { id: business.id } });
  }
});

test("una carga de imagen anterior no puede sobrescribir la versión más reciente", async () => {
  const suffix = crypto.randomUUID();
  const business = await db.business.create({ data: { name: `Versionado imagen ${suffix}` } });
  const product = await db.product.create({ data: { businessId: business.id, sku: `REV-${suffix}`, name: "Producto versionado", price: 1000, imageRevision: 1 } });
  let finalPath: string | null = null;
  let staleSource: string | null = null;
  let currentSource: string | null = null;
  try {
    const stalePng = await sharp({ create: { width: 100, height: 100, channels: 3, background: "#cc0000" } }).png().toBuffer();
    const currentPng = await sharp({ create: { width: 100, height: 100, channels: 3, background: "#00cc00" } }).png().toBuffer();
    staleSource = await storePendingImage(business.id, new File([stalePng], "anterior.png", { type: "image/png" }) as unknown as globalThis.File);
    const stale = await enqueueJob(db, { type: "PROCESS_IMAGE", businessId: business.id, payload: { entity: "PRODUCT", entityId: product.id, revision: 1, sourcePath: staleSource } });
    await db.product.update({ where: { id: product.id }, data: { imageRevision: 2 } });
    currentSource = await storePendingImage(business.id, new File([currentPng], "actual.png", { type: "image/png" }) as unknown as globalThis.File);
    const current = await enqueueJob(db, { type: "PROCESS_IMAGE", businessId: business.id, payload: { entity: "PRODUCT", entityId: product.id, revision: 2, sourcePath: currentSource } });
    assert.equal((await finishJob(stale.id)).status, "COMPLETED");
    assert.equal((await db.product.findUniqueOrThrow({ where: { id: product.id } })).imagePath, null);
    assert.equal((await finishJob(current.id)).status, "COMPLETED");
    finalPath = (await db.product.findUniqueOrThrow({ where: { id: product.id } })).imagePath;
    assert.ok(finalPath);
    const pixel = await sharp(await readTenantMedia(business.id, finalPath)).raw().toBuffer();
    assert.ok(pixel[1] > pixel[0]);
  } finally {
    await removeTenantMedia(business.id, finalPath);
    await removeTenantMedia(business.id, staleSource);
    await removeTenantMedia(business.id, currentSource);
    await db.backgroundJob.deleteMany({ where: { businessId: business.id } });
    await db.product.deleteMany({ where: { businessId: business.id } });
    await db.business.delete({ where: { id: business.id } });
  }
});
