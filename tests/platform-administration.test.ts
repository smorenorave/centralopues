import assert from "node:assert/strict";
import test from "node:test";
import { db } from "../src/lib/db";
import { createPlatformSessionToken, readPlatformSessionToken } from "../src/lib/platform-session-token";
import { createSessionToken, readSessionToken } from "../src/lib/session-token";
import { adminBusinessUpdateSchema, adminUserUpdateSchema } from "../src/lib/validators";
import { purgeBusinessNow, restoreBusiness, softDeleteBusiness } from "../src/lib/business-deletion";

test("las sesiones globales y las sesiones de negocio no son intercambiables", async () => {
  const previous = process.env.AUTH_SECRET;
  process.env.AUTH_SECRET = "prueba-segura-con-mas-de-treinta-y-dos-caracteres";
  try {
    const platformToken = await createPlatformSessionToken({ adminId: "admin-test", name: "Admin", role: "SUPER_ADMIN" });
    const tenantToken = await createSessionToken({ userId: "user-test", businessId: "business-test", name: "Usuario", role: "ADMIN" });
    assert.equal((await readPlatformSessionToken(platformToken))?.adminId, "admin-test");
    assert.equal(await readSessionToken(platformToken), null);
    assert.equal((await readSessionToken(tenantToken))?.businessId, "business-test");
    assert.equal(await readPlatformSessionToken(tenantToken), null);
  } finally {
    if (previous === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = previous;
  }
});

test("la validación administrativa restringe estados y contraseñas temporales", () => {
  const base = { name: "Negocio seguro", phone: null, address: null, taxId: null, currency: "COP", timezone: "America/Bogota", status: "ACTIVE", supportNotes: null, suspensionReason: null, planCode: "FREE", subscriptionStatus: "TRIAL", subscriptionEndsAt: null, autoRenew: false };
  assert.equal(adminBusinessUpdateSchema.safeParse(base).success, true);
  assert.equal(adminBusinessUpdateSchema.safeParse({ ...base, status: "IMPERSONATED" }).success, false);
  assert.equal(adminUserUpdateSchema.safeParse({ name: "Usuario prueba", email: "user@example.com", phone: null, role: "ADMIN", active: true, temporaryPassword: "corta" }).success, false);
});

test("las sesiones y auditorías de soporte permanecen asociadas al negocio objetivo", async () => {
  const suffix = crypto.randomUUID();
  const admin = await db.platformAdmin.create({ data: { name: "Admin aislamiento", email: `platform-${suffix}@example.com`, passwordHash: "hash", role: "SUPER_ADMIN" } });
  const businessA = await db.business.create({ data: { name: `Soporte A ${suffix}` } });
  const businessB = await db.business.create({ data: { name: `Soporte B ${suffix}` } });
  try {
    const supportA = await db.supportSession.create({ data: { platformAdminId: admin.id, businessId: businessA.id, reason: "Prueba explícita de aislamiento", expiresAt: new Date(Date.now() + 60_000) } });
    await db.platformAdminAuditLog.createMany({ data: [
      { platformAdminId: admin.id, businessId: businessA.id, supportSessionId: supportA.id, action: "SUPPORT_VIEW", entity: "BUSINESS", entityId: businessA.id, summary: "Vista A" },
      { platformAdminId: admin.id, businessId: businessB.id, action: "UPDATE", entity: "BUSINESS", entityId: businessB.id, summary: "Cambio B" },
    ] });
    const visibleForA = await db.platformAdminAuditLog.findMany({ where: { businessId: businessA.id } });
    assert.deepEqual(visibleForA.map((log) => log.summary), ["Vista A"]);
    assert.equal((await db.supportSession.findUnique({ where: { id: supportA.id } }))?.businessId, businessA.id);
  } finally {
    await db.platformAdminAuditLog.deleteMany({ where: { platformAdminId: admin.id } });
    await db.supportSession.deleteMany({ where: { platformAdminId: admin.id } });
    await db.business.deleteMany({ where: { id: { in: [businessA.id, businessB.id] } } });
    await db.platformAdmin.delete({ where: { id: admin.id } });
  }
});

test("la eliminación de un negocio exige el nombre, bloquea el negocio y programa la purga", async () => {
  const suffix = crypto.randomUUID();
  const admin = await db.platformAdmin.create({ data: { name: "Admin eliminación", email: `delete-${suffix}@example.com`, passwordHash: "hash", role: "SUPER_ADMIN" } });
  const business = await db.business.create({ data: { name: `Negocio a eliminar ${suffix}` } });
  const user = await db.user.create({ data: { businessId: business.id, name: "Usuario", email: `deleted-${suffix}@example.com`, passwordHash: "hash" } });
  try {
    await assert.rejects(softDeleteBusiness({ businessId: business.id, platformAdminId: admin.id, confirmationName: "nombre incorrecto" }));
    assert.equal((await db.business.findUniqueOrThrow({ where: { id: business.id } })).active, true);

    await softDeleteBusiness({ businessId: business.id, platformAdminId: admin.id, confirmationName: business.name });
    const deleted = await db.business.findUniqueOrThrow({ where: { id: business.id } });
    assert.equal(deleted.active, false);
    assert.equal(deleted.status, "DELETED");
    assert.ok(deleted.deletedAt);
    assert.equal((await db.user.findUniqueOrThrow({ where: { id: user.id } })).active, true);
    assert.equal(await db.platformAdminAuditLog.count({ where: { businessId: business.id, action: "SOFT_DELETE" } }), 1);
    assert.equal(await db.backgroundJob.count({ where: { businessId: business.id, type: "PURGE_BUSINESS", status: "PENDING" } }), 1);
  } finally {
    await db.backgroundJob.deleteMany({ where: { businessId: business.id } });
    await db.platformAdminAuditLog.deleteMany({ where: { platformAdminId: admin.id } });
    await db.user.deleteMany({ where: { businessId: business.id } });
    await db.business.delete({ where: { id: business.id } });
    await db.platformAdmin.delete({ where: { id: admin.id } });
  }
});

test("un negocio eliminado puede restaurarse y volver a programar una purga", async () => {
  const suffix = crypto.randomUUID();
  const admin = await db.platformAdmin.create({ data: { name: "Admin restauración", email: `restore-${suffix}@example.com`, passwordHash: "hash", role: "SUPER_ADMIN" } });
  const business = await db.business.create({ data: { name: `Negocio restaurable ${suffix}` } });
  try {
    await softDeleteBusiness({ businessId: business.id, platformAdminId: admin.id, confirmationName: business.name });
    await restoreBusiness({ businessId: business.id, platformAdminId: admin.id, confirmationName: business.name });
    const restored = await db.business.findUniqueOrThrow({ where: { id: business.id } });
    assert.equal(restored.active, true);
    assert.equal(restored.deletedAt, null);
    assert.equal(await db.backgroundJob.count({ where: { businessId: business.id, type: "PURGE_BUSINESS" } }), 0);
    await softDeleteBusiness({ businessId: business.id, platformAdminId: admin.id, confirmationName: business.name });
    assert.equal(await db.backgroundJob.count({ where: { businessId: business.id, type: "PURGE_BUSINESS", status: "PENDING" } }), 1);
  } finally {
    await db.backgroundJob.deleteMany({ where: { businessId: business.id } });
    await db.platformAdminAuditLog.deleteMany({ where: { platformAdminId: admin.id } });
    await db.business.delete({ where: { id: business.id } });
    await db.platformAdmin.delete({ where: { id: admin.id } });
  }
});

test("la purga definitiva elimina los datos y conserva una auditoría sin relación huérfana", async () => {
  const suffix = crypto.randomUUID();
  const admin = await db.platformAdmin.create({ data: { name: "Admin purga", email: `purge-${suffix}@example.com`, passwordHash: "hash", role: "SUPER_ADMIN" } });
  const business = await db.business.create({ data: { name: `Negocio purgable ${suffix}` } });
  await db.user.create({ data: { businessId: business.id, name: "Usuario purga", email: `purge-user-${suffix}@example.com`, passwordHash: "hash" } });
  try {
    await softDeleteBusiness({ businessId: business.id, platformAdminId: admin.id, confirmationName: business.name });
    await purgeBusinessNow({ businessId: business.id, platformAdminId: admin.id, confirmationName: business.name });
    assert.equal(await db.business.findUnique({ where: { id: business.id } }), null);
    const audit = await db.platformAdminAuditLog.findFirstOrThrow({ where: { platformAdminId: admin.id, action: "HARD_DELETE" } });
    assert.equal(audit.businessId, null);
  } finally {
    await db.platformAdminAuditLog.deleteMany({ where: { platformAdminId: admin.id } });
    await db.platformAdmin.delete({ where: { id: admin.id } });
  }
});
