import assert from 'node:assert/strict';
import test from 'node:test';
import { comboSchema } from '../src/lib/validators';

const base = { name: 'Bono de cinco sesiones', price: 200 };
test('admite varias unidades del mismo servicio y conserva los paquetes mixtos', () => {
  assert.equal(comboSchema.parse({ ...base, items: [{ productId: 'masaje', quantity: 5 }] }).items[0].quantity, 5);
  assert.equal(comboSchema.parse({ ...base, items: [{ productId: 'masaje', quantity: 1 }, { productId: 'crema', quantity: 1 }] }).items.length, 2);
});
test('rechaza paquetes vacíos, una sola unidad, duplicados y cantidades inválidas', () => {
  for (const items of [[], [{ productId: 'a', quantity: 1 }], [{ productId: 'a', quantity: 0 }], [{ productId: 'a', quantity: -2 }], [{ productId: 'a', quantity: 2 }, { productId: 'a', quantity: 3 }]]) {
    assert.equal(comboSchema.safeParse({ ...base, items }).success, false);
  }
});
test('rechaza precio cero y vigencia invertida de un bono', () => {
  const items = [{ productId: 'masaje', quantity: 5 }];
  assert.equal(comboSchema.safeParse({ ...base, price: 0, items }).success, false);
  assert.equal(comboSchema.safeParse({ ...base, items, startsAt: '2026-10-22T10:00:00Z', endsAt: '2026-10-21T10:00:00Z' }).success, false);
});
