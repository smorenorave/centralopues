import assert from "node:assert/strict";
import test from "node:test";
import { db } from "../src/lib/db";
import { allocateNextSku, allocateNextVariantSku } from "../src/lib/skus";

test("los SKU son secuenciales e independientes por negocio", async () => {
  const suffix = crypto.randomUUID();
  const [businessA, businessB] = await Promise.all([
    db.business.create({ data: { name: `SKU A ${suffix}` } }),
    db.business.create({ data: { name: `SKU B ${suffix}` } }),
  ]);
  try {
    const [firstA, firstB] = await Promise.all([
      db.$transaction((tx) => allocateNextSku(tx, businessA.id)),
      db.$transaction((tx) => allocateNextSku(tx, businessB.id)),
    ]);
    assert.equal(firstA, "PROD-000001");
    assert.equal(firstB, "PROD-000001");
    const concurrent = await Promise.all(Array.from({ length: 8 }, () => db.$transaction((tx) => allocateNextSku(tx, businessA.id))));
    assert.deepEqual([...concurrent].sort(), Array.from({ length: 8 }, (_, index) => `PROD-${String(index + 2).padStart(6, "0")}`));
    assert.equal((await db.business.findUniqueOrThrow({ where: { id: businessA.id } })).nextSku, 10);
  } finally {
    await db.business.deleteMany({ where: { id: { in: [businessA.id, businessB.id] } } });
  }
});

test("los SKU de variantes son secuenciales dentro de su producto", async () => {
  const suffix = crypto.randomUUID();
  const business = await db.business.create({ data: { name: `SKU variante ${suffix}` } });
  try {
    const product = await db.product.create({ data: { businessId: business.id, sku: "PROD-000001", name: "Camiseta" } });
    const values = await Promise.all(Array.from({ length: 5 }, () => db.$transaction((tx) => allocateNextVariantSku(tx, business.id, product.id))));
    assert.deepEqual([...values].sort(), Array.from({ length: 5 }, (_, index) => `PROD-000001-V${String(index + 1).padStart(3, "0")}`));
    assert.equal((await db.product.findUniqueOrThrow({ where: { id: product.id } })).nextVariantSku, 6);
  } finally {
    await db.product.deleteMany({ where: { businessId: business.id } });
    await db.business.delete({ where: { id: business.id } });
  }
});

test("las variantes permanecen internas y se consultan dentro de su producto", async () => {
  const suffix = crypto.randomUUID();
  const business = await db.business.create({ data: { name: `Catálogo padre ${suffix}` } });
  try {
    const product = await db.product.create({ data: { businessId: business.id, sku: `P-${suffix}`, name: "Camiseta", showInCatalog: true, showInSales: true } });
    const variant = await db.productVariant.create({ data: { businessId: business.id, productId: product.id, sku: `V-${suffix}`, attributesJson: JSON.stringify([{ name: "Talla", value: "M" }]), attributeSignature: suffix } });
    const administrative = await db.product.findMany({ where: { businessId: business.id }, include: { productVariants: true } });
    assert.deepEqual(administrative.map((item) => item.id), [product.id]);
    assert.deepEqual(administrative[0].productVariants.map((item) => item.id), [variant.id]);
    assert.equal((await db.product.findUniqueOrThrow({ where: { id: product.id } })).active, true);
  } finally {
    await db.product.deleteMany({ where: { businessId: business.id } });
    await db.business.delete({ where: { id: business.id } });
  }
});
