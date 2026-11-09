import assert from "node:assert/strict";
import test from "node:test";
import { calculateSale, formatMoney, fromCents, toCents } from "../src/lib/money";

test("muestra euros con céntimos y conserva el formato predeterminado COP", () => {
  assert.equal(formatMoney(49.95, "EUR").replace(/\s/g, " "), "49,95 €");
  assert.equal(formatMoney(12500), new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(12500));
});

test("convierte dinero sin errores binarios comunes", () => {
  assert.equal(toCents(10.1 + 20.2), 3030);
  assert.equal(fromCents(3030), 30.3);
});

test("calcula subtotal, descuentos y total en centavos", () => {
  const result = calculateSale([
    { quantity: 2, unitPrice: 12500, discount: 1000 },
    { quantity: 1, unitPrice: 7800 },
  ], 800);
  assert.deepEqual(result, { subtotal: 32800, itemDiscount: 1000, globalDiscount: 800, total: 31000 });
});

test("rechaza descuentos superiores al valor vendido", () => {
  assert.throws(() => calculateSale([{ quantity: 1, unitPrice: 100, discount: 101 }]), /descuento/);
});
