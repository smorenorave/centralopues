import assert from "node:assert/strict";
import test from "node:test";
import { csvTemplate, parseCsvRows } from "../src/lib/csv-import";

test("cada plantilla CSV coincide con la estructura que acepta el backend", () => {
  for (const type of ["PRODUCT", "SERVICE", "INPUT", "CUSTOMER", "SUPPLIER", "EXPENSE", "PROMOTION"] as const) {
    const rows = parseCsvRows(type, csvTemplate(type));
    assert.equal(rows.length, 1);
    assert.ok(Object.values(rows[0]).some(Boolean));
  }
});

test("el parser CSV acepta comas, punto y coma y celdas entre comillas", () => {
  const comma = parseCsvRows("CUSTOMER", 'nombre,telefono,correo,documento,notas\r\n"Gómez, Ana",3000000000,ana@example.com,1,"Cliente, frecuente"');
  assert.equal(comma[0].nombre, "Gómez, Ana");
  assert.equal(comma[0].notas, "Cliente, frecuente");
  const semicolon = parseCsvRows("CUSTOMER", "nombre;telefono;correo;documento;notas\nAna;3000000000;ana@example.com;1;Frecuente");
  assert.equal(semicolon[0].correo, "ana@example.com");
  assert.throws(() => parseCsvRows("CUSTOMER", "nombre,telefono\nAna,3000000000"), /Faltan columnas obligatorias/i);
});

test("la plantilla de productos agrupa varias filas como variantes del mismo padre", () => {
  const [row] = parseCsvRows("PRODUCT", csvTemplate("PRODUCT"));
  const variants = JSON.parse(row.__variants) as Array<{ name: string; attributes: Array<{ name: string; value: string }>; stock: string }>;
  assert.equal(variants.length, 2);
  assert.equal(variants[0].name, "Azul M");
  assert.deepEqual(variants[0].attributes, [{ name: "Color", value: "Azul" }, { name: "Talla", value: "M" }]);
  assert.equal(variants[0].stock, "5");
  assert.equal(variants[1].name, "Roja S");
});

test("una carga CSV admite diez mil clientes y rechaza una fila adicional", () => {
  const header = "nombre,telefono,correo,documento,notas";
  const rows = Array.from({ length: 10_000 }, (_, i) => `Cliente ${i},,,${i},`);
  const csv = [header, ...rows].join("\n");
  assert.equal(parseCsvRows("CUSTOMER", csv).length, 10_000);
  assert.throws(() => parseCsvRows("CUSTOMER", csv + "\nOtro,,,10000,"), /10\.000/);
});
