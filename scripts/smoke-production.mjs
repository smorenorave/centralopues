import prismaPackage from "../src/generated/prisma-client/index.js";
import { spawnSync } from "node:child_process";
import sharp from "sharp";

const { PrismaClient } = prismaPackage;
const db = new PrismaClient();
const baseUrl = process.env.SMOKE_BASE_URL || "http://localhost:3101";
const suffix = crypto.randomUUID();
const createdBusinessIds = [];

async function request(path, { cookie, method = "GET", body, rawBody, headers = {} } = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: { ...(body === undefined ? {} : { "content-type": "application/json" }), ...(cookie ? { cookie } : {}), ...headers },
    body: rawBody ?? (body === undefined ? undefined : JSON.stringify(body)),
  });
  const data = await response.json().catch(() => ({}));
  return { response, data };
}

function drainJobs() {
  const result = spawnSync(process.execPath, ["scripts/run-tsx.cjs", "--env-file=.env", "scripts/drain-jobs.ts"], {
    cwd: process.cwd(),
    encoding: "utf8",
  });
  if (result.status !== 0) throw new Error(`Worker de prueba: ${result.stderr || result.stdout}`);
}

async function uploadImage(path, cookie, color) {
  const image = await sharp({
    create: { width: 64, height: 64, channels: 3, background: color },
  }).png().toBuffer();
  const form = new FormData();
  form.append("image", new Blob([image], { type: "image/png" }), "smoke.png");
  const upload = await request(path, { cookie, method: "POST", rawBody: form });
  if (![200, 202].includes(upload.response.status) || !upload.data.jobId) throw new Error(`Carga de imagen: ${upload.response.status} ${JSON.stringify(upload.data)}`);
  drainJobs();
  const job = await request(`/api/jobs/${upload.data.jobId}`, { cookie });
  if (job.response.status !== 200 || job.data.status !== "COMPLETED" || typeof job.data.result?.imageUrl !== "string") {
    throw new Error(`Procesamiento de imagen: ${job.response.status} ${JSON.stringify(job.data)}`);
  }
  const stored = await fetch(`${baseUrl}${job.data.result.imageUrl}`, { headers: { cookie } });
  if (!stored.ok || stored.headers.get("content-type") !== "image/webp" || (await stored.arrayBuffer()).byteLength === 0) {
    throw new Error("La imagen procesada no se pudo recuperar.");
  }
  return job.data.result.imageUrl;
}

async function uploadProductImage(productId, cookie, color) {
  return uploadImage(`/api/products/${productId}/image`, cookie, color);
}

async function uploadVariantImage(productId, variantId, cookie, color) {
  return uploadImage(`/api/products/${productId}/variants/${variantId}/image`, cookie, color);
}

async function register(label) {
  const email = `smoke-${label}-${suffix}@example.test`;
  const result = await request("/api/auth/register", { method: "POST", body: { businessName: `Smoke ${label} ${suffix}`, ownerName: `Admin ${label}`, email, phone: null, password: `Smoke-${suffix}!` } });
  if (result.response.status !== 201) throw new Error(`Registro ${label}: ${result.response.status} ${JSON.stringify(result.data)}`);
  const cookie = result.response.headers.get("set-cookie")?.split(";", 1)[0];
  if (!cookie) throw new Error("El registro no entregó una cookie de sesión.");
  const user = await db.user.findUniqueOrThrow({ where: { email } });
  createdBusinessIds.push(user.businessId);
  return { cookie, businessId: user.businessId };
}

function productBody(name, extra = {}) {
  return { name, type: "PRODUCT", category: "Prueba", description: null, unit: "unidad", cost: 100, price: 1000, stock: 1, minStock: 0, trackStock: true, showInCatalog: true, showInSales: true, inputs: [], ...extra };
}

try {
  const health = await request("/api/health");
  if (health.response.status !== 200 || health.data.status !== "ok") throw new Error("El health check no está saludable.");
  const [tenantA, tenantB] = await Promise.all([register("A"), register("B")]);
  const emptyDashboard = await request("/api/dashboard", { cookie: tenantA.cookie });
  if (emptyDashboard.response.status !== 200 || emptyDashboard.data.metrics?.month !== 0 || emptyDashboard.data.metrics?.products !== 0 || emptyDashboard.data.metrics?.customers !== 0) throw new Error(`Dashboard de negocio nuevo: ${emptyDashboard.response.status} ${JSON.stringify(emptyDashboard.data)}`);
  const creations = await Promise.all(Array.from({ length: 8 }, (_, index) => request("/api/products", { cookie: tenantA.cookie, method: "POST", body: productBody(`Producto ${index + 1}`) })));
  if (creations.some(({ response }) => response.status !== 201)) throw new Error(`Altas concurrentes: ${creations.map(({ response }) => response.status).join(",")}`);
  const skus = creations.map(({ data }) => data.sku).sort();
  const expected = Array.from({ length: 8 }, (_, index) => `PROD-${String(index + 1).padStart(6, "0")}`);
  if (JSON.stringify(skus) !== JSON.stringify(expected)) throw new Error(`Secuencia SKU inesperada: ${skus.join(",")}`);
  const otherTenant = await request("/api/products", { cookie: tenantB.cookie, method: "POST", body: productBody("Producto B") });
  if (otherTenant.response.status !== 201 || otherTenant.data.sku !== "PROD-000001") throw new Error("La secuencia no quedó aislada por negocio.");
  const customer = await request("/api/customers", { cookie: tenantA.cookie, method: "POST", body: { name: "Cliente smoke", phone: "3000000000", email: null, document: null, notes: null } });
  if (customer.response.status !== 201) throw new Error(`Cliente negocio nuevo: ${customer.response.status} ${JSON.stringify(customer.data)}`);
  const supplier = await request("/api/suppliers", { cookie: tenantA.cookie, method: "POST", body: { name: "Proveedor smoke", phone: null, email: null, notes: null, productIds: [] } });
  if (supplier.response.status !== 201) throw new Error(`Proveedor negocio nuevo: ${supplier.response.status} ${JSON.stringify(supplier.data)}`);
  const expense = await request("/api/expenses", { cookie: tenantA.cookie, method: "POST", body: { category: "Prueba", description: "Gasto smoke", amount: 100, spentAt: new Date().toISOString(), supplierId: supplier.data.id, paymentMethod: "CASH", recurring: false, recurrence: null, notes: null } });
  if (expense.response.status !== 201) throw new Error(`Gasto negocio nuevo: ${expense.response.status} ${JSON.stringify(expense.data)}`);
  const promotion = await request("/api/promotions", { cookie: tenantA.cookie, method: "POST", body: { name: "Promoción smoke", type: "PERCENTAGE", fixedPrice: null, discountPercent: 5, startsAt: null, endsAt: null, active: true, applyToChildren: false, productIds: [creations[2].data.id], variantIds: [] } });
  if (promotion.response.status !== 201) throw new Error(`Promoción negocio nuevo: ${promotion.response.status} ${JSON.stringify(promotion.data)}`);
  const combo = await request("/api/combos", { cookie: tenantA.cookie, method: "POST", body: { name: "Combo smoke", description: "Prueba", price: 1500, startsAt: null, endsAt: null, active: true, items: [{ productId: creations[3].data.id, variantId: null, quantity: 1 }, { productId: creations[4].data.id, variantId: null, quantity: 1 }] } });
  if (combo.response.status !== 201) throw new Error(`Combo negocio nuevo: ${combo.response.status} ${JSON.stringify(combo.data)}`);
  const bulkCombos = await request("/api/combos/bulk", { cookie: tenantA.cookie, method: "POST", body: { combos: [{ name: "Combo generado A", description: null, price: 1700, startsAt: null, endsAt: null, active: true, items: [{ productId: creations[5].data.id, variantId: null, quantity: 1 }, { productId: creations[6].data.id, variantId: null, quantity: 1 }] }, { name: "Combo generado B", description: null, price: 1800, startsAt: null, endsAt: null, active: true, items: [{ productId: creations[6].data.id, variantId: null, quantity: 1 }, { productId: creations[7].data.id, variantId: null, quantity: 1 }] }] } });
  if (bulkCombos.response.status !== 201 || bulkCombos.data.created !== 2) throw new Error(`Combos masivos: ${bulkCombos.response.status} ${JSON.stringify(bulkCombos.data)}`);
  const settings = await request("/api/business", { cookie: tenantA.cookie });
  if (settings.response.status !== 200 || settings.data.name == null) throw new Error(`Configuración negocio nuevo: ${settings.response.status} ${JSON.stringify(settings.data)}`);
  const csvForm = new FormData(); csvForm.set("type", "CUSTOMER"); csvForm.set("file", new Blob([`nombre,telefono,correo,documento,notas\nCliente CSV ${suffix},3110000000,,,Importado`], { type: "text/csv" }), "clientes.csv");
  const importPreview = await request("/api/imports/preview", { cookie: tenantA.cookie, method: "POST", rawBody: csvForm });
  if (importPreview.response.status !== 201 || importPreview.data.validRecords !== 1) throw new Error(`Vista previa CSV: ${importPreview.response.status} ${JSON.stringify(importPreview.data)}`);
  const importConfirm = await request(`/api/imports/${importPreview.data.id}/confirm`, { cookie: tenantA.cookie, method: "POST" });
  if (importConfirm.response.status !== 200 || importConfirm.data.imported !== 1) throw new Error(`Confirmación CSV: ${importConfirm.response.status} ${JSON.stringify(importConfirm.data)}`);

  const csvProductName = `Producto CSV ${suffix}`;
  const productHeaders = ["nombre","sku","categoria","marca","codigo_barras","descripcion","caracteristicas","unidad_medida","costo","precio","impuesto","peso","stock_actual","stock_minimo","controlar_stock","mostrar_catalogo","mostrar_ventas","proveedor","sku_proveedor","variante_nombre","variante_sku","variante_codigo_barras","variante_atributos","variante_costo","variante_precio","variante_impuesto","variante_peso","variante_stock_actual","variante_stock_minimo","variante_controlar_stock","variante_activo"];
  const productBase = [csvProductName,"","Ropa","Smoke","","Importado con variantes","","unidad","500","1200","0","","0","0","true","true","true","Proveedor smoke","SMOKE-CSV"];
  const productCsv = [productHeaders, [...productBase,"Azul M","","","Color=Azul|Talla=M","450","1250","0","","3","1","true","true"], [...productBase,"Roja S","","","Color=Rojo|Talla=S","","","","","2","0","true","true"]].map((row) => row.join(",")).join("\n");
  const productCsvForm = new FormData(); productCsvForm.set("type", "PRODUCT"); productCsvForm.set("file", new Blob([productCsv], { type: "text/csv" }), "productos.csv");
  const productImportPreview = await request("/api/imports/preview", { cookie: tenantA.cookie, method: "POST", rawBody: productCsvForm });
  if (productImportPreview.response.status !== 201 || productImportPreview.data.validRecords !== 1 || productImportPreview.data.errorRecords !== 0) throw new Error(`Vista previa CSV de producto: ${productImportPreview.response.status} ${JSON.stringify(productImportPreview.data)}`);
  const productImportConfirm = await request(`/api/imports/${productImportPreview.data.id}/confirm`, { cookie: tenantA.cookie, method: "POST" });
  if (productImportConfirm.response.status !== 200 || productImportConfirm.data.imported !== 1) throw new Error(`Confirmación CSV de producto: ${productImportConfirm.response.status} ${JSON.stringify(productImportConfirm.data)}`);
  const importedProduct = await db.product.findFirstOrThrow({ where: { businessId: tenantA.businessId, name: csvProductName }, include: { productVariants: true, suppliers: true } });
  if (!/^PROD-\d{6}$/.test(importedProduct.sku) || importedProduct.productVariants.length !== 2 || importedProduct.productVariants.some((variant) => !variant.sku.startsWith(`${importedProduct.sku}-V`)) || importedProduct.suppliers.length !== 1) throw new Error("El CSV de producto no conservó variantes, SKU jerárquicos o proveedor.");

  const variantProduct = await request("/api/products", { cookie: tenantA.cookie, method: "POST", body: productBody("Producto con variantes", { stock: 0 }) });
  const child = await request(`/api/products/${variantProduct.data.id}/variants`, { cookie: tenantA.cookie, method: "POST", body: { name: null, barcode: null, attributes: [{ name: "Talla", value: "M" }], description: null, cost: null, price: null, taxRate: null, weight: null, stock: 2, minStock: 0, trackStock: true, active: true, inputs: [] } });
  if (child.response.status !== 201) throw new Error(`Crear variante: ${child.response.status} ${JSON.stringify(child.data)}`);
  if (child.data.sku !== `${variantProduct.data.sku}-V001`) throw new Error(`SKU de variante inesperado: ${child.data.sku}`);
  const variantImageUrl = await uploadVariantImage(variantProduct.data.id, child.data.id, tenantA.cookie, "#2563eb");
  if (!variantImageUrl.includes(`/variants/${child.data.id}/image`)) throw new Error("La imagen de variante no quedó asociada a la referencia correcta.");
  const catalog = await request("/api/products?type=PRODUCT&catalog=true", { cookie: tenantA.cookie });
  if (catalog.data.some((item) => item.id === variantProduct.data.id) || !catalog.data.some((item) => item.id === child.data.id && item.productId === variantProduct.data.id)) throw new Error("El catálogo no sustituyó el producto por su variante.");
  const sellable = await request("/api/products?sellable=true", { cookie: tenantA.cookie });
  const sellableParent = sellable.data.find((item) => item.id === variantProduct.data.id);
  if (!sellableParent || !sellableParent.variants?.some((item) => item.id === child.data.id && item.variantId === child.data.id)) throw new Error("Ventas no devolvió el producto con sus variantes seleccionables.");
  if (catalog.data.some((item) => item.businessId === tenantB.businessId)) throw new Error("Se mezclaron datos entre negocios.");

  const variantCombo = await request("/api/combos", { cookie: tenantA.cookie, method: "POST", body: { name: "Combo con variante smoke", description: "Descuenta la referencia exacta", price: 1800, startsAt: null, endsAt: null, active: true, items: [{ productId: variantProduct.data.id, variantId: child.data.id, quantity: 1 }, { productId: creations[3].data.id, variantId: null, quantity: 1 }] } });
  if (variantCombo.response.status !== 201) throw new Error(`Combo con variante: ${variantCombo.response.status} ${JSON.stringify(variantCombo.data)}`);
  const variantComboSale = await request("/api/sales", { cookie: tenantA.cookie, method: "POST", body: { customerId: null, paymentMethod: "CASH", discount: 0, cashReceived: 2000, notes: null, items: [{ comboId: variantCombo.data.id, quantity: 1, discount: 0 }] }, headers: { "idempotency-key": `smoke-combo-variant-${suffix}` } });
  if (variantComboSale.response.status !== 201) throw new Error(`Venta de combo con variante: ${variantComboSale.response.status} ${JSON.stringify(variantComboSale.data)}`);
  const [variantAfterCombo, productAfterCombo, comboComponent] = await Promise.all([db.productVariant.findUniqueOrThrow({ where: { id: child.data.id } }), db.product.findUniqueOrThrow({ where: { id: creations[3].data.id } }), db.saleComboComponent.findFirst({ where: { businessId: tenantA.businessId, saleItem: { saleId: variantComboSale.data.id }, variantId: child.data.id } })]);
  if (Number(variantAfterCombo.stock) !== 1 || Number(productAfterCombo.stock) !== 0 || !comboComponent || comboComponent.sku !== child.data.sku) throw new Error("La venta del combo no descontó o registró la variante exacta.");

  const recipeInput = await request("/api/products", { cookie: tenantA.cookie, method: "POST", body: { ...productBody("Pan de prueba", { type: "INPUT", unit: "unidad", cost: 50, price: 0, stock: 10 }), showInCatalog: false, showInSales: false } });
  const recipeProduct = await request("/api/products", { cookie: tenantA.cookie, method: "POST", body: productBody("Producto con receta", { stock: 0, trackStock: false, inputs: [{ inputId: recipeInput.data.id, quantity: 2 }] }) });
  const recipeVariant = await request(`/api/products/${recipeProduct.data.id}/variants`, { cookie: tenantA.cookie, method: "POST", body: { name: null, barcode: null, attributes: [{ name: "Tamaño", value: "Mediano" }], description: null, cost: null, price: null, taxRate: null, weight: null, stock: 0, minStock: 0, trackStock: false, active: true, inputs: [] } });
  const recipeSale = await request("/api/sales", { cookie: tenantA.cookie, method: "POST", body: { customerId: null, paymentMethod: "CASH", discount: 0, cashReceived: 2000, notes: null, items: [{ productId: recipeProduct.data.id, variantId: recipeVariant.data.id, quantity: 1, discount: 0 }] }, headers: { "idempotency-key": `smoke-recipe-${suffix}` } });
  if (recipeSale.response.status !== 201) throw new Error(`Venta con receta heredada: ${recipeSale.response.status} ${JSON.stringify(recipeSale.data)}`);
  const storedInput = await db.product.findUniqueOrThrow({ where: { id: recipeInput.data.id } });
  const consumption = await db.saleInputConsumption.findFirst({ where: { businessId: tenantA.businessId, saleItem: { saleId: recipeSale.data.id } } });
  if (Number(storedInput.stock) !== 8 || Number(consumption?.quantity) !== 2 || Number(consumption?.totalCost) !== 100) throw new Error("La receta heredada de la variante no descontó ni calculó correctamente los insumos.");

  const imageProduct = creations[1].data;
  const editWithoutImage = await request(`/api/products/${imageProduct.id}`, { cookie: tenantA.cookie, method: "PATCH", body: productBody("Producto editado sin cambiar imagen", { stock: 1 }) });
  if (editWithoutImage.response.status !== 200 || editWithoutImage.data.name !== "Producto editado sin cambiar imagen") throw new Error(`Editar producto sin imagen: ${editWithoutImage.response.status} ${JSON.stringify(editWithoutImage.data)}`);
  const firstImageUrl = await uploadProductImage(imageProduct.id, tenantA.cookie, "#e11d48");
  const replacementImageUrl = await uploadProductImage(imageProduct.id, tenantA.cookie, "#16a34a");
  if (firstImageUrl === replacementImageUrl) throw new Error("El reemplazo conservó la referencia de imagen anterior.");
  const refreshedProducts = await request("/api/products", { cookie: tenantA.cookie });
  const refreshedProduct = refreshedProducts.data.find((item) => item.id === imageProduct.id);
  if (refreshedProducts.response.status !== 200 || refreshedProduct?.imageUrl !== replacementImageUrl) {
    throw new Error("La referencia de la nueva imagen no quedó persistida en el producto.");
  }
  const deleteImage = await request(`/api/products/${imageProduct.id}/image`, { cookie: tenantA.cookie, method: "DELETE" });
  if (deleteImage.response.status !== 200) throw new Error(`Eliminar imagen: ${deleteImage.response.status}`);
  const removedImage = await request(`/api/products/${imageProduct.id}/image`, { cookie: tenantA.cookie });
  if (removedImage.response.status !== 404) throw new Error("El producto todavía expone una imagen después de eliminarla.");

  const saleProduct = creations[0].data;
  const saleBody = { customerId: null, paymentMethod: "CASH", discount: 0, cashReceived: 2000, notes: null, items: [{ productId: saleProduct.id, comboId: null, quantity: 1, discount: 0 }] };
  const firstKey = `smoke-sale-a-${suffix}`;
  const concurrentSales = await Promise.all([
    request("/api/sales", { cookie: tenantA.cookie, method: "POST", body: saleBody, headers: { "idempotency-key": firstKey } }),
    request("/api/sales", { cookie: tenantA.cookie, method: "POST", body: saleBody, headers: { "idempotency-key": `smoke-sale-b-${suffix}` } }),
  ]);
  const statuses = concurrentSales.map(({ response }) => response.status).sort();
  if (statuses[0] !== 201 || statuses[1] !== 409) throw new Error(`Concurrencia de venta inesperada: ${statuses.join(",")}`);
  const successfulKey = concurrentSales[0].response.status === 201 ? firstKey : `smoke-sale-b-${suffix}`;
  const replay = await request("/api/sales", { cookie: tenantA.cookie, method: "POST", body: saleBody, headers: { "idempotency-key": successfulKey } });
  if (replay.response.status !== 200 || replay.response.headers.get("x-idempotent-replay") !== "true") throw new Error("La repetición idempotente no devolvió la venta original.");
  console.log("[smoke] OK: negocio nuevo, dashboard vacío, módulos base, CSV, combos, recetas, SKU, imágenes, aislamiento, concurrencia e idempotencia.");
} finally {
  for (const businessId of createdBusinessIds) {
    await db.saleInputConsumption.deleteMany({ where: { businessId } }).catch(() => undefined);
    await db.saleComboComponent.deleteMany({ where: { businessId } }).catch(() => undefined);
    await db.inventoryMovement.deleteMany({ where: { businessId } }).catch(() => undefined);
    await db.saleItem.deleteMany({ where: { businessId } }).catch(() => undefined);
    await db.sale.deleteMany({ where: { businessId } }).catch(() => undefined);
    await db.comboItem.deleteMany({ where: { businessId } }).catch(() => undefined);
    await db.combo.deleteMany({ where: { businessId } }).catch(() => undefined);
    await db.promotionVariant.deleteMany({ where: { businessId } }).catch(() => undefined);
    await db.promotionProduct.deleteMany({ where: { businessId } }).catch(() => undefined);
    await db.promotion.deleteMany({ where: { businessId } }).catch(() => undefined);
    await db.productVariantInput.deleteMany({ where: { businessId } }).catch(() => undefined);
    await db.productInput.deleteMany({ where: { businessId } }).catch(() => undefined);
    await db.supplierProduct.deleteMany({ where: { businessId } }).catch(() => undefined);
    await db.expense.deleteMany({ where: { businessId } }).catch(() => undefined);
    await db.passwordResetRequest.deleteMany({ where: { businessId } }).catch(() => undefined);
    await db.dataImport.deleteMany({ where: { businessId } }).catch(() => undefined);
    await db.auditLog.deleteMany({ where: { businessId } }).catch(() => undefined);
    await db.supportSession.deleteMany({ where: { businessId } }).catch(() => undefined);
    await db.subscription.deleteMany({ where: { businessId } }).catch(() => undefined);
    await db.customer.deleteMany({ where: { businessId } }).catch(() => undefined);
    await db.supplier.deleteMany({ where: { businessId } }).catch(() => undefined);
    await db.productVariant.deleteMany({ where: { businessId } }).catch(() => undefined);
    await db.product.deleteMany({ where: { businessId } }).catch(() => undefined);
    await db.user.deleteMany({ where: { businessId } }).catch(() => undefined);
    await db.backgroundJob.deleteMany({ where: { businessId } }).catch(() => undefined);
    await db.business.delete({ where: { id: businessId } }).catch(() => undefined);
  }
  await db.$disconnect();
}
