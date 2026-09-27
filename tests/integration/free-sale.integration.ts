import assert from "node:assert/strict";
import { db } from "../../src/lib/db";
import { createSessionToken, SESSION_COOKIE } from "../../src/lib/session-token";

async function run() {
  const business = await db.business.create({ data: { name: "Prueba temporal venta libre" } });
  try {
    const user = await db.user.create({ data: { businessId: business.id, name: "Prueba", email: `${crypto.randomUUID()}@example.invalid`, passwordHash: "test-only", role: "ADMIN" } });
    const cookie = `${SESSION_COOKIE}=${await createSessionToken({ userId: user.id, businessId: business.id, name: user.name, role: user.role })}`;
    const request = (path: string, method = "GET", body?: unknown) => fetch(`http://127.0.0.1:3104/api/sales${path}`, { method, headers: { cookie, "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const response = await request("", "POST", { paymentMethod: "TRANSFER", items: [{ freeSale: { concept: "Servicio puntual", value: 125.5 }, quantity: 1 }] });
    assert.equal(response.status, 201, await response.clone().text());
    const sale = await response.json();
    assert.equal(sale.total, 125.5);
    assert.equal(sale.items[0].productName, "Servicio puntual");
    assert.equal(sale.items[0].productId, null);
    assert.equal(sale.items[0].variantId, null);
    assert.equal(sale.items[0].comboId, null);
    assert.equal((await (await request("")).json())[0].id, sale.id);
    assert.equal((await request(`/${sale.id}`, "PATCH", { action: "VOID", reason: "Prueba de anulación" })).status, 200);
    assert.equal(await db.product.count({ where: { businessId: business.id } }), 0);
    assert.equal(await db.inventoryMovement.count({ where: { businessId: business.id } }), 0);
    console.log("PASS: venta libre registrada y listada; anulación sin productos ni movimientos de inventario.");
  } finally {
    await db.sale.deleteMany({ where: { businessId: business.id } });
    await db.business.delete({ where: { id: business.id } });
    await db.$disconnect();
  }
}
run().catch((error) => { console.error(error); process.exitCode = 1; });
