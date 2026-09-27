import assert from "node:assert/strict";
import test from "node:test";
import { db } from "../src/lib/db";

test("dos salidas simultáneas no pueden dejar inventario negativo", async () => {
  const suffix = crypto.randomUUID();
  const business = await db.business.create({ data: { name: `Concurrencia ${suffix}` } });
  const product = await db.product.create({ data: { businessId: business.id, sku: `CON-${suffix}`, name: "Última unidad", stock: 1, price: 1000 } });
  try {
    const attempts = await Promise.all([
      db.product.updateMany({ where: { id: product.id, businessId: business.id, stock: { gte: 1 } }, data: { stock: { decrement: 1 } } }),
      db.product.updateMany({ where: { id: product.id, businessId: business.id, stock: { gte: 1 } }, data: { stock: { decrement: 1 } } }),
    ]);
    assert.equal(attempts.reduce((sum, result) => sum + result.count, 0), 1);
    assert.equal(Number((await db.product.findUniqueOrThrow({ where: { id: product.id } })).stock), 0);
  } finally {
    await db.product.deleteMany({ where: { businessId: business.id } });
    await db.business.delete({ where: { id: business.id } });
  }
});

test("la clave idempotente impide crear la misma venta dos veces", async () => {
  const suffix = crypto.randomUUID();
  const business = await db.business.create({ data: { name: `Idempotencia ${suffix}` } });
  const user = await db.user.create({ data: { businessId: business.id, name: "Cajero", email: `cashier-${suffix}@example.com`, passwordHash: "hash" } });
  const data = { businessId: business.id, userId: user.id, number: `V-${suffix}`, paymentMethod: "CASH", subtotal: 1000, total: 1000, cashReceived: 2000, changeDue: 1000, requestKey: `request-${suffix}` };
  try {
    const results = await Promise.allSettled([
      db.sale.create({ data }),
      db.sale.create({ data: { ...data, number: `V2-${suffix}` } }),
    ]);
    assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
    assert.equal(await db.sale.count({ where: { businessId: business.id, requestKey: data.requestKey } }), 1);
  } finally {
    await db.sale.deleteMany({ where: { businessId: business.id } });
    await db.user.deleteMany({ where: { businessId: business.id } });
    await db.business.delete({ where: { id: business.id } });
  }
});
