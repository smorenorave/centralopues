import assert from "node:assert/strict";
import sharp from "sharp";
import { db } from "../../src/lib/db";
import { createSessionToken, SESSION_COOKIE } from "../../src/lib/session-token";
import { removeTenantMedia } from "../../src/lib/media";

const origin = process.env.LANDING_TEST_ORIGIN;
if (!origin || !/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(origin)) throw new Error("LANDING_TEST_ORIGIN debe apuntar al servidor local de validación.");
const ids: string[] = [];
const paths: { businessId: string; path: string }[] = [];
async function run() {
try {
  const prefix = "landing-test-" + crypto.randomUUID().slice(0, 8);
  const a = await db.business.create({ data: { name: "Prueba temporal landing A" } }); ids.push(a.id);
  const b = await db.business.create({ data: { name: "Prueba temporal landing B" } }); ids.push(b.id);
  const user = await db.user.create({ data: { businessId: a.id, name: "Prueba", email: prefix + "@example.invalid", passwordHash: "not-a-login", role: "ADMIN" } });
  const userB = await db.user.create({ data: { businessId: b.id, name: "Prueba B", email: prefix + "-b@example.invalid", passwordHash: "not-a-login", role: "ADMIN" } });
  const cookie = SESSION_COOKIE + "=" + await createSessionToken({ userId: user.id, businessId: a.id, name: user.name, role: "ADMIN" });
  const cookieB = SESSION_COOKIE + "=" + await createSessionToken({ userId: userB.id, businessId: b.id, name: userB.name, role: "ADMIN" });
  async function call(path: string, method = "GET", body?: unknown, auth?: string) {
    const response = await fetch(origin + path, { method, headers: { ...(auth ? { Cookie: auth } : {}), ...(body ? { "Content-Type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const data = response.headers.get("content-type")?.includes("json") ? await response.json() : null;
    return { response, data };
  }
  const settings = { slug: prefix, enabled: true, whatsapp: "573000000000" };
  const editorPage = await fetch(origin + "/landing-page", { headers: { Cookie: cookie } });
  assert.equal(editorPage.status, 200);
  assert.ok((await editorPage.text()).includes('href="/landing-page"'), "El menú debe incluir Landing Page");
  assert.equal((await call("/api/landing")).response.status, 401);
  assert.equal((await call("/api/landing", "PUT", settings, cookie)).response.status, 200);
  assert.equal((await call("/api/landing", "PUT", settings, cookieB)).response.status, 409);
  assert.equal((await call("/api/landing/availability?slug=" + prefix, "GET", undefined, cookieB)).data.available, false);
  await call("/api/landing", "PUT", { ...settings, slug: prefix + "-b" }, cookieB);
  const p = await db.product.create({ data: { businessId: a.id, name: "Producto de prueba", sku: "TEST", price: 100, cost: 12, description: "Descripción original", trackStock: false } });
  const pb = await db.product.create({ data: { businessId: b.id, name: "Producto ajeno", sku: "TEST", price: 999, trackStock: false } });
  const hidden = await db.product.create({ data: { businessId: a.id, name: "Producto privado", sku: "HIDDEN", price: 1, trackStock: false } });
  const v = await db.productVariant.create({ data: { businessId: a.id, productId: p.id, sku: "V1", attributesJson: '[{"name":"Color","value":"Verde"}]', attributeSignature: "test", trackStock: false } });
  const extra = { selected: true, extraDescription: "Complemento comercial", attributes: [{ name: "Uso", value: "Prueba" }] };
  assert.equal((await call("/api/landing/products/" + pb.id, "PATCH", extra, cookie)).response.status, 404);
  assert.equal((await call("/api/landing/products/" + p.id, "PATCH", extra, cookie)).response.status, 200);
  assert.equal((await call("/api/landing/products/" + pb.id, "PATCH", extra, cookieB)).response.status, 200);
  await assert.rejects(db.landingProduct.create({ data: { businessId: b.id, productId: hidden.id, selected: true, extraDescription: "", attributesJson: "[]" } }), (e: unknown) => typeof e === "object" && e !== null && "code" in e && e.code === "P2003");
  const publicPath = "/api/public/landing/" + prefix;
  let catalog = await call(publicPath);
  assert.equal(catalog.response.status, 200);
  assert.match(catalog.response.headers.get("cache-control")!, /no-store/);
  assert.equal(catalog.data.products.length, 1);
  assert.equal(catalog.data.products[0].variants[0].price, 100);
  assert.equal(catalog.data.products[0].description, "Descripción original");
  assert.equal(catalog.data.products[0].extraDescription, "Complemento comercial");
  for (const privateKey of ["cost", "businessId", "imagePath", "recipeInputs", "passwordHash", "taxId"]) assert.ok(!JSON.stringify(catalog.data).includes('"' + privateKey + '"'));
  const appearance = { ...settings, brandName: "Marca de prueba", primaryColor: "#ffffff", buttonColor: "#f4d000", contactInfo: "Contacto público", mainBenefit: "Beneficio real", targetAudience: "NO PUBLICAR" };
  assert.equal((await call("/api/landing", "PUT", appearance, cookie)).response.status, 200);
  assert.equal((await call("/api/landing", "PUT", { ...appearance, primaryColor: "red" }, cookie)).response.status, 422);
  catalog = await call(publicPath);
  assert.equal(catalog.data.name, "Marca de prueba");
  assert.equal(catalog.data.buttonColor, "#f4d000");
  assert.equal(catalog.data.contactInfo, "Contacto público");
  assert.ok(!JSON.stringify(catalog.data).includes("NO PUBLICAR"));
  const sold = await db.product.create({ data: { businessId: a.id, name: "Z más vendido", sku: "SOLD", price: 50, trackStock: false } });
  await call("/api/landing/products/" + sold.id, "PATCH", extra, cookie);
  const sale = await db.sale.create({ data: { businessId: a.id, userId: user.id, number: "TEST-1", subtotal: 150, total: 150, paymentMethod: "CASH", items: { create: { productId: sold.id, productName: sold.name, sku: sold.sku, quantity: 3, unitPrice: 50, unitCost: 0, lineTotal: 150 } } } });
  assert.equal((await call(publicPath)).data.products[0].id, sold.id);
  await db.sale.update({ where: { id: sale.id }, data: { status: "CANCELLED" } });
  assert.equal((await call(publicPath)).data.products[0].id, p.id, "Ventas anuladas no cuentan; desempate por nombre");
  await db.sale.delete({ where: { id: sale.id } });
  await call("/api/landing/products/" + sold.id, "PATCH", { ...extra, selected: false }, cookie);
  const order = { productId: p.id, variantId: v.id, quantity: 2, expectedPrice: 100 };
  assert.equal((await call(publicPath + "/order", "POST", { ...order, variantId: null })).response.status, 422);
  assert.equal((await call(publicPath + "/order", "POST", { ...order, productId: pb.id })).response.status, 404);
  assert.equal((await call(publicPath + "/order", "POST", { ...order, variantId: "foreign" })).response.status, 422);
  assert.equal((await call(publicPath + "/order", "POST", order)).data.total, 200);
  await db.product.update({ where: { id: p.id }, data: { price: 125, name: "Nombre actualizado" } });
  catalog = await call(publicPath);
  assert.equal(catalog.data.products[0].name, "Nombre actualizado");
  assert.equal(catalog.data.products[0].variants[0].price, 125);
  assert.equal((await call(publicPath + "/order", "POST", order)).response.status, 409);
  await db.productVariant.update({ where: { id: v.id }, data: { price: 140 } });
  assert.equal((await call(publicPath)).data.products[0].variants[0].price, 140);
  const promotion = await db.promotion.create({ data: { businessId: a.id, name: "Promoción prueba", type: "PERCENTAGE", discountPercent: 10, applyToChildren: true } });
  await db.promotionProduct.create({ data: { businessId: a.id, promotionId: promotion.id, productId: p.id } });
  assert.equal((await call(publicPath)).data.products[0].variants[0].price, 126);
  const file = await sharp({ create: { width: 50, height: 50, channels: 3, background: "#123456" } }).png().toBuffer();
  const form = new FormData(); form.set("image", new Blob([new Uint8Array(file)], { type: "image/png" }), "test.png");
  for (const kind of ["logo", "banner"]) {
    const result = await fetch(origin + "/api/landing/appearance?kind=" + kind, { method: "POST", headers: { Cookie: cookie }, body: form });
    assert.equal(result.status, 200);
    const page = await db.landingPage.findUniqueOrThrow({ where: { businessId: a.id } });
    paths.push({ businessId: a.id, path: kind === "logo" ? page.logoPath! : page.bannerPath! });
    assert.equal((await call(publicPath + "/media?" + kind + "=1")).response.status, 200);
    assert.equal((await call("/api/public/landing/" + prefix + "-b/media?" + kind + "=1")).response.status, 404);
    assert.equal((await call("/api/landing/appearance?kind=" + kind)).response.status, 401);
  }
  const upload = await fetch(origin + "/api/landing/products/" + p.id + "/images", { method: "POST", headers: { Cookie: cookie }, body: form });
  assert.equal(upload.status, 201);
  const image = await upload.json();
  const imageRow = await db.landingImage.findUniqueOrThrow({ where: { id: image.id } }); paths.push({ businessId: a.id, path: imageRow.path });
  const media = publicPath + "/media?productId=" + p.id + "&imageId=" + image.id;
  assert.equal((await call(media)).response.status, 200);
  assert.equal((await call("/api/public/landing/" + prefix + "-b/media?productId=" + p.id + "&imageId=" + image.id)).response.status, 404);
  assert.equal((await call("/api/landing/products/" + p.id + "/images/" + image.id, "GET", undefined, cookieB)).response.status, 404);
  await call("/api/landing/products/" + p.id, "PATCH", { ...extra, selected: false }, cookie);
  assert.equal((await call(publicPath)).data.products.length, 0);
  assert.equal((await call(media)).response.status, 404);
  await call("/api/landing/products/" + p.id, "PATCH", extra, cookie);
  await call("/api/landing", "PUT", { ...settings, slug: prefix + "-new" }, cookie);
  assert.equal((await call(publicPath)).response.status, 404);
  const renamed = "/api/public/landing/" + prefix + "-new";
  assert.equal((await call(renamed)).data.products[0].extraDescription, extra.extraDescription);
  assert.equal((await call(renamed)).data.products[0].images.length, 1);
  await call("/api/landing", "PUT", { ...settings, slug: prefix + "-new", enabled: false }, cookie);
  assert.equal((await call(renamed)).response.status, 404);
  assert.equal((await call(renamed + "/media?productId=" + p.id + "&imageId=" + image.id)).response.status, 404);
  assert.equal((await call(renamed + "/order", "POST", order)).response.status, 404);
  await call("/api/landing", "PUT", { ...settings, slug: prefix + "-new" }, cookie);
  await db.business.update({ where: { id: a.id }, data: { active: false } });
  assert.equal((await call(renamed)).response.status, 404);
  assert.equal(await db.sale.count({ where: { businessId: a.id } }), 0);
  assert.equal((await db.product.findUniqueOrThrow({ where: { id: p.id } })).description, "Descripción original");
  console.log("PASS: HTTP auth, tenant isolation, public allowlist, prices, variants, promotions, images, slug rename, disable, no sale side effects.");
} finally {
  for (const value of paths) await removeTenantMedia(value.businessId, value.path);
  for (const id of ids) await db.business.delete({ where: { id } });
  await db.$disconnect();
}
}
run().catch((error) => { console.error(error); process.exitCode = 1; });




