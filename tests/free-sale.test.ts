import assert from "node:assert/strict";
import test from "node:test";
import { saleSchema } from "../src/lib/validators";
import { calculateSale } from "../src/lib/money";

test("venta libre exige concepto y valor positivo sin referencias al catálogo", () => {
  const parse = (freeSale: unknown, extra = {}) => saleSchema.safeParse({ paymentMethod: "TRANSFER", items: [{ freeSale, quantity: 1, ...extra }] });
  assert.equal(parse({ concept: " Trabajo especial ", value: 25000 }).success, true);
  for (const value of [0, -1, NaN, Infinity, "25000", null, 0.001]) assert.equal(parse({ concept: "Trabajo", value }).success, false);
  assert.equal(parse({ concept: "   ", value: 100 }).success, false);
  for (const extra of [{ productId: "p" }, { comboId: "c" }, { variantId: "v" }]) assert.equal(parse({ concept: "Trabajo", value: 100 }, extra).success, false);
});

test("venta mixta mantiene cálculo existente de precios y descuentos", () => {
  const sale = saleSchema.parse({ paymentMethod: "TRANSFER", discount: 5, items: [
    { productId: "p", quantity: 2, unitPrice: 10, discount: 1 },
    { freeSale: { concept: "Trabajo", value: 25.5 }, quantity: 1 },
  ] });
  const total = calculateSale(sale.items.map((item) => ({ ...item, unitPrice: item.freeSale?.value ?? item.unitPrice! })), sale.discount);
  assert.equal(total.total, 39.5);
});
