import assert from "node:assert/strict";
import test from "node:test";
import { db } from "../src/lib/db";

test("las claves compuestas impiden relacionar datos de negocios diferentes", async () => {
  let businessA: { id: string } | null = null;
  let businessB: { id: string } | null = null;
  try {
    [businessA, businessB] = await Promise.all([
      db.business.create({ data: { name: "Negocio de prueba A", slug: `test-a-${crypto.randomUUID()}` } }),
      db.business.create({ data: { name: "Negocio de prueba B", slug: `test-b-${crypto.randomUUID()}` } }),
    ]);
    const productA = await db.product.create({ data: { businessId: businessA.id, sku: `A-${crypto.randomUUID()}`, name: "Producto A", type: "PRODUCT", price: 1000 } });
    const inputB = await db.product.create({ data: { businessId: businessB.id, sku: `B-${crypto.randomUUID()}`, name: "Insumo B", type: "INPUT", stock: 10 } });

    await assert.rejects(
      db.productInput.create({ data: { businessId: businessA.id, productId: productA.id, inputId: inputB.id, quantity: 1 } }),
      (error: unknown) => typeof error === "object" && error !== null && "code" in error && error.code === "P2003",
    );
    const visibleFromA = await db.product.findMany({ where: { businessId: businessA.id } });
    assert.deepEqual(visibleFromA.map((product) => product.name), ["Producto A"]);
  } finally {
    if (businessA || businessB) await db.business.deleteMany({ where: { id: { in: [businessA?.id, businessB?.id].filter(Boolean) as string[] } } });
  }
});
