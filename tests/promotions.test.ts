import assert from "node:assert/strict";
import test from "node:test";
import { getPromotionalPrice, isScheduledActive } from "../src/lib/promotions";

const now = new Date("2026-09-09T15:00:00.000Z");

test("una promoción sin fecha final permanece vigente", () => {
  assert.equal(isScheduledActive({ active: true, startsAt: null, endsAt: null }, now), true);
});

test("una promoción finalizada deja de aplicarse automáticamente", () => {
  assert.equal(isScheduledActive({ active: true, startsAt: null, endsAt: "2026-09-09T14:59:59.000Z" }, now), false);
});

test("elige el mejor precio vigente y conserva el precio original", () => {
  const result = getPromotionalPrice(10000, [
    { promotion: { id: "percent", name: "10%", type: "PERCENTAGE", fixedPrice: null, discountPercent: 10, active: true, startsAt: null, endsAt: null } },
    { promotion: { id: "fixed", name: "Precio especial", type: "FIXED_PRICE", fixedPrice: 8500, discountPercent: null, active: true, startsAt: null, endsAt: null } },
  ], [], now);
  assert.equal(result.originalPrice, 10000);
  assert.equal(result.price, 8500);
  assert.equal(result.promotion?.id, "fixed");
});

test("la promoción directa tiene prioridad sobre una heredada más barata", () => {
  const direct = { promotion: { id: "direct", name: "Directa", type: "PERCENTAGE", fixedPrice: null, discountPercent: 10, active: true, startsAt: null, endsAt: null } };
  const inherited = { promotion: { id: "parent", name: "Padre", type: "PERCENTAGE", fixedPrice: null, discountPercent: 30, active: true, startsAt: null, endsAt: null, applyToChildren: true } };
  const result = getPromotionalPrice(10000, [direct], [inherited], now);
  assert.equal(result.price, 9000);
  assert.equal(result.promotion?.source, "DIRECT");
});

test("al finalizar la promoción directa vuelve a la promoción vigente del padre", () => {
  const endedDirect = { promotion: { id: "direct", name: "Directa", type: "PERCENTAGE", fixedPrice: null, discountPercent: 20, active: true, startsAt: null, endsAt: "2026-09-09T14:59:59.000Z" } };
  const inherited = { promotion: { id: "parent", name: "Padre", type: "PERCENTAGE", fixedPrice: null, discountPercent: 10, active: true, startsAt: null, endsAt: null, applyToChildren: true } };
  const result = getPromotionalPrice(10000, [endedDirect], [inherited], now);
  assert.equal(result.price, 9000);
  assert.equal(result.promotion?.source, "INHERITED");
});

test("una promoción del padre no se hereda si la opción está desactivada", () => {
  const parent = { promotion: { id: "parent", name: "Padre", type: "PERCENTAGE", fixedPrice: null, discountPercent: 10, active: true, startsAt: null, endsAt: null, applyToChildren: false } };
  assert.equal(getPromotionalPrice(10000, [], [parent], now).price, 10000);
});
