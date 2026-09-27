import assert from "node:assert/strict";
import test from "node:test";
import { landingSlug, landingSettingsSchema, landingOrderSchema, whatsappOrder } from "../src/lib/landing-validation";

test("la dirección se normaliza y rechaza rutas, reservadas y formatos ambiguos", () => {
  assert.equal(landingSlug.parse("  Mi-Tienda  "), "mi-tienda");
  for (const value of ["api", "admin", "../negocio", "-tienda", "tienda-", "mi--tienda", "niño", "https://tienda.com", "a".repeat(64)]) assert.equal(landingSlug.safeParse(value).success, false, value);
});
test("WhatsApp exige formato internacional y normaliza separadores", () => {
  assert.equal(landingSettingsSchema.parse({ slug: "mi-tienda", enabled: false, whatsapp: "+57 (300) 000-0000" }).whatsapp, "573000000000");
  for (const whatsapp of ["", "0123456789", "+57hola", "123", "1".repeat(16)]) assert.equal(landingSettingsSchema.safeParse({ slug: "mi-tienda", enabled: true, whatsapp }).success, false);
});
test("un pedido rechaza cantidades inválidas y obliga a revisar precios modificados", () => {
  const base = { productId: "a", variantId: null, expectedPrice: 10 };
  for (const quantity of [0, -1, 1.5, Infinity, 10000]) assert.equal(landingOrderSchema.safeParse({ ...base, quantity }).success, false);
  assert.throws(() => whatsappOrder({ whatsapp: "573000000000", currency: "COP", name: "Prueba", variant: null, quantity: 1, price: 11, expectedPrice: 10 }), /precio cambió/);
});
test("WhatsApp codifica producto, variante, cantidad y total calculado en centavos", () => {
  const result = whatsappOrder({ whatsapp: "573000000000", currency: "USD", name: "Café & té #1", variant: "Color: verde / talla M", quantity: 3, price: 10.1, expectedPrice: 10.1 });
  assert.equal(result.total, 30.3);
  const url = new URL(result.url);
  assert.equal(url.origin, "https://wa.me"); assert.equal(url.pathname, "/573000000000");
  const message = url.searchParams.get("text")!;
  for (const phrase of ["Café & té #1", "Color: verde / talla M", "Cantidad: 3", "Precio unitario:", "Total:", "USD"]) assert.ok(message.includes(phrase));
});


test("personalización valida colores y conserva campos omitidos en clientes anteriores", () => {
  const base = { slug: "mi-tienda", enabled: true, whatsapp: "573000000000" };
  assert.equal(landingSettingsSchema.parse(base).brandName, undefined);
  assert.equal(landingSettingsSchema.parse({ ...base, primaryColor: "#00aAfF" }).primaryColor, "#00aAfF");
  for (const color of ["red", "#fff", "#12345678", "url(https://example.invalid)", "<script>"]) {
    assert.equal(landingSettingsSchema.safeParse({ ...base, buttonColor: color }).success, false);
  }
  assert.equal(landingSettingsSchema.safeParse({ ...base, contactInfo: "a".repeat(2001) }).success, false);
});
