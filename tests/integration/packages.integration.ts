import assert from 'node:assert/strict';
import { PrismaClient } from '../../src/generated/prisma-client';
import { createSessionToken, SESSION_COOKIE } from '../../src/lib/session-token';
const db = new PrismaClient();
async function main() {
  const url = new URL(process.env.DATABASE_URL ?? '');
  assert.ok(['localhost', '127.0.0.1'].includes(url.hostname) && url.port === '3308' && url.pathname === '/centralopues_local' && process.env.NODE_ENV !== 'production');
  const business = await db.business.create({ data: { name: `Prueba temporal paquetes ${crypto.randomUUID()}`, businessMode: 'BOTH', currency: 'EUR' } });
  try {
    const user = await db.user.create({ data: { businessId: business.id, email: `${crypto.randomUUID()}@example.invalid`, name: 'Prueba', passwordHash: 'test-only', role: 'ADMIN' } });
    const cookie = `${SESSION_COOKIE}=${await createSessionToken({ userId: user.id, businessId: business.id, name: user.name, role: user.role })}`;
    const request = (path: string, method = 'GET', body?: unknown) => fetch(`http://127.0.0.1:3100/api/${path}`, { method, headers: { cookie, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const product = await db.product.create({ data: { businessId: business.id, sku: 'TEST-P', name: 'Crema de prueba', price: 30, stock: 10, trackStock: true } });
    const service = await db.product.create({ data: { businessId: business.id, sku: 'TEST-S', name: 'Masaje de prueba', type: 'SERVICE', price: 50, trackStock: false } });
    const input = await db.product.create({ data: { businessId: business.id, sku: 'TEST-I', name: 'Aceite de prueba', type: 'INPUT', price: 0, stock: 20, trackStock: true } });
    await db.productInput.create({ data: { businessId: business.id, productId: service.id, inputId: input.id, quantity: 1 } });
    async function create(name: string, items: { productId: string; quantity: number }[]) {
      const response = await request('combos', 'POST', { name, price: 200, items });
      assert.equal(response.status, 201, await response.clone().text()); return response.json();
    }
    const repeated = await create('Cinco masajes', [{ productId: service.id, quantity: 5 }]);
    const mixed = await create('Crema y masaje', [{ productId: product.id, quantity: 2 }, { productId: service.id, quantity: 1 }]);
    const productOnly = await create('Dos cremas', [{ productId: product.id, quantity: 2 }]);
    const saleResponse = await request('sales', 'POST', { paymentMethod: 'CARD', items: [{ comboId: mixed.id, quantity: 2, unitPrice: 1 }] });
    assert.equal(saleResponse.status, 201, await saleResponse.clone().text()); const sale = await saleResponse.json();
    assert.equal(sale.total, 400, 'El servidor usa el precio del paquete, no el enviado por el cliente.');
    assert.equal(Number((await db.product.findUniqueOrThrow({ where: { id: product.id } })).stock), 6);
    assert.equal(Number((await db.product.findUniqueOrThrow({ where: { id: input.id } })).stock), 18);
    assert.equal((await request(`sales/${sale.id}`, 'PATCH', { action: 'VOID', reason: 'Verificación automática de paquetes' })).status, 200);
    assert.equal(Number((await db.product.findUniqueOrThrow({ where: { id: product.id } })).stock), 10);
    assert.equal(Number((await db.product.findUniqueOrThrow({ where: { id: input.id } })).stock), 20);
    await db.business.update({ where: { id: business.id }, data: { businessMode: 'SERVICES' } });
    const serviceCatalog = await (await request('combos?catalog=true')).json();
    assert.deepEqual(serviceCatalog.map((entry: { id: string }) => entry.id), [repeated.id]);
    const serviceSale = await request('sales', 'POST', { paymentMethod: 'CARD', items: [{ comboId: repeated.id, quantity: 1 }] });
    assert.equal(serviceSale.status, 201, await serviceSale.clone().text());
    assert.equal(Number((await db.product.findUniqueOrThrow({ where: { id: input.id } })).stock), 15);
    assert.equal((await request('sales', 'POST', { paymentMethod: 'CARD', items: [{ comboId: mixed.id, quantity: 1 }] })).status, 422);
    await db.business.update({ where: { id: business.id }, data: { businessMode: 'PRODUCTS' } });
    const productCatalog = await (await request('combos?catalog=true')).json();
    assert.deepEqual(productCatalog.map((entry: { id: string }) => entry.id), [productOnly.id]);
    const foreign = await db.product.findFirst({ where: { businessId: { not: business.id }, active: true, type: 'SERVICE' } });
    assert.ok(foreign);
    assert.equal((await request('combos', 'POST', { name: 'Cruce rechazado', price: 20, items: [{ productId: foreign.id, quantity: 5 }] })).status, 422);
    console.log('PASS: paquetes repetidos/mixtos, precio servidor, venta, stock, insumos, anulación, modalidades y aislamiento.');
  } finally {
    // Solo se eliminan registros del negocio temporal creado por esta ejecución.
    await db.$transaction(async (tx) => {
      await tx.salePayment.deleteMany({ where: { businessId: business.id } });
      await tx.inventoryMovement.deleteMany({ where: { businessId: business.id } });
      await tx.sale.deleteMany({ where: { businessId: business.id } });
      await tx.comboItem.deleteMany({ where: { businessId: business.id } });
      await tx.productInput.deleteMany({ where: { businessId: business.id } });
      await tx.business.delete({ where: { id: business.id } });
    });
    await db.$disconnect();
  }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
