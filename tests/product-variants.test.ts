import assert from "node:assert/strict";
import test from "node:test";
import { db } from "../src/lib/db";
import { variantAttributeSignature, variantDisplayName } from "../src/lib/product-variants";
import { serializeProduct } from "../src/lib/serializers";
import { productVariantSchema } from "../src/lib/validators";

test("el nombre editable de una variante no duplica el nombre del producto", () => {
  assert.equal(variantDisplayName("Camiseta deportiva", "Azul · M"), "Camiseta deportiva · Azul · M");
  assert.equal(variantDisplayName("Camiseta deportiva", "Camiseta deportiva - Azul - M"), "Camiseta deportiva - Azul - M");
});

test("los atributos son opcionales y el nombre diferencia variantes sin atributos", () => {
  const base = { name: "Botella grande", attributes: [], stock: 0, minStock: 0, trackStock: true, active: true, inheritInputs: true, inputs: [] };
  assert.equal(productVariantSchema.safeParse(base).success, true);
  assert.notEqual(variantAttributeSignature([], "Botella grande"), variantAttributeSignature([], "Botella pequeña"));
  assert.equal(productVariantSchema.safeParse({ ...base, name: null }).success, false);
});

test("una variante hereda la receta y una receta propia tiene prioridad", async () => {
  const suffix = crypto.randomUUID();
  const business = await db.business.create({ data: { name: `Recetas variantes ${suffix}` } });
  try {
    const ingredient = await db.product.create({ data: { businessId: business.id, sku: `I-${suffix}`, name: "Pan", type: "INPUT", unit: "unidad", cost: 500, stock: 20 } });
    const product = await db.product.create({ data: { businessId: business.id, sku: `P-${suffix}`, name: "Hamburguesa", cost: 2000, price: 10000 } });
    await db.productInput.create({ data: { businessId: business.id, productId: product.id, inputId: ingredient.id, quantity: 1 } });
    const inherited = await db.productVariant.create({ data: { businessId: business.id, productId: product.id, sku: `V1-${suffix}`, attributesJson: JSON.stringify([{ name: "Tamaño", value: "Pequeña" }]), attributeSignature: `${suffix}-1` } });
    const own = await db.productVariant.create({ data: { businessId: business.id, productId: product.id, sku: `V2-${suffix}`, attributesJson: JSON.stringify([{ name: "Tamaño", value: "Grande" }]), attributeSignature: `${suffix}-2`, inheritsRecipe: false } });
    const ownEmpty = await db.productVariant.create({ data: { businessId: business.id, productId: product.id, sku: `V3-${suffix}`, name: "Sin receta", attributesJson: "[]", attributeSignature: `${suffix}-3`, inheritsRecipe: false } });
    await db.productVariantInput.create({ data: { businessId: business.id, variantId: own.id, inputId: ingredient.id, quantity: 3 } });

    const load = () => db.product.findUniqueOrThrow({ where: { id: product.id }, include: { recipeInputs: { include: { input: true } }, productVariants: { include: { recipeInputs: { include: { input: true } } }, orderBy: { sku: "asc" } } } });
    let serialized = serializeProduct(await load());
    assert.equal(serialized.variants.find((variant) => variant.id === inherited.id)?.inputs[0]?.quantity, 1);
    assert.equal(serialized.variants.find((variant) => variant.id === inherited.id)?.inherited.inputs, true);
    assert.equal(serialized.variants.find((variant) => variant.id === own.id)?.inputs[0]?.quantity, 3);
    assert.equal(serialized.variants.find((variant) => variant.id === own.id)?.inherited.inputs, false);
    assert.deepEqual(serialized.variants.find((variant) => variant.id === ownEmpty.id)?.inputs, []);
    assert.equal(serialized.variants.find((variant) => variant.id === ownEmpty.id)?.inherited.inputs, false);

    await db.productInput.updateMany({ where: { businessId: business.id, productId: product.id }, data: { quantity: 2 } });
    serialized = serializeProduct(await load());
    assert.equal(serialized.variants.find((variant) => variant.id === inherited.id)?.inputs[0]?.quantity, 2);
    assert.equal(serialized.variants.find((variant) => variant.id === own.id)?.inputs[0]?.quantity, 3);
    assert.deepEqual(serialized.variants.find((variant) => variant.id === ownEmpty.id)?.inputs, []);
  } finally {
    await db.business.delete({ where: { id: business.id } });
  }
});
