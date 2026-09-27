import { PrismaClient } from "../src/generated/prisma-client";
import bcrypt from "bcryptjs";
import { createHash } from "node:crypto";

const db = new PrismaClient();

async function main() {
  const seedEmail = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const seedPassword = process.env.SEED_ADMIN_PASSWORD;
  const businessName = process.env.SEED_BUSINESS_NAME ?? "Mi negocio";
  const platformEmail = process.env.SEED_PLATFORM_ADMIN_EMAIL?.trim().toLowerCase();
  const platformPassword = process.env.SEED_PLATFORM_ADMIN_PASSWORD;

  const freePlan = await db.plan.upsert({
    where: { code: "FREE" },
    update: {},
    create: { code: "FREE", name: "Inicial", description: "Plan de entrada para negocios nuevos", monthlyPrice: 0, featuresJson: JSON.stringify(["Ventas", "Inventario", "Catálogo"]) },
  });
  await db.plan.upsert({
    where: { code: "PRO" },
    update: {},
    create: { code: "PRO", name: "Profesional", description: "Operación completa y soporte prioritario", monthlyPrice: 79000, featuresJson: JSON.stringify(["Ventas", "Inventario", "Catálogo", "Reportes", "Soporte prioritario"]) },
  });

  if ((platformEmail && !platformPassword) || (!platformEmail && platformPassword)) {
    throw new Error("Define juntas SEED_PLATFORM_ADMIN_EMAIL y SEED_PLATFORM_ADMIN_PASSWORD.");
  }
  if (platformEmail && platformPassword) {
    if (platformPassword.length < 12) throw new Error("SEED_PLATFORM_ADMIN_PASSWORD debe tener al menos 12 caracteres.");
    const platformPasswordHash = await bcrypt.hash(platformPassword, 12);
    await db.platformAdmin.upsert({
      where: { email: platformEmail },
      update: { name: "Administrador principal", passwordHash: platformPasswordHash, role: "SUPER_ADMIN", active: true },
      create: { name: "Administrador principal", email: platformEmail, passwordHash: platformPasswordHash, role: "SUPER_ADMIN" },
    });
  }

  if ((seedEmail && !seedPassword) || (!seedEmail && seedPassword)) {
    throw new Error("Define juntas SEED_ADMIN_EMAIL y SEED_ADMIN_PASSWORD.");
  }
  if (!seedEmail || !seedPassword) return;
  if (seedPassword.length < 12) throw new Error("SEED_ADMIN_PASSWORD debe tener al menos 12 caracteres.");
  const email = seedEmail;
  const password = seedPassword;

  let user = await db.user.findFirst({ where: { email }, include: { business: true } });
  if (!user) {
    const business = await db.business.create({ data: { name: businessName, slug: `mi-negocio-${crypto.randomUUID().slice(0, 6)}` } });
    user = await db.user.create({
      data: { businessId: business.id, name: "Administrador", email, passwordHash: await bcrypt.hash(password, 12), role: "ADMIN" },
      include: { business: true },
    });
  }

  const businessId = user.businessId;
  await db.subscription.upsert({
    where: { businessId },
    update: {},
    create: { businessId, planId: freePlan.id, status: "TRIAL", endsAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) },
  });
  if (!user.business.slug) {
    await db.business.update({ where: { id: businessId }, data: { slug: `mi-negocio-${businessId.slice(-6).toLowerCase()}` } });
  }
  if ((await db.product.count({ where: { businessId } })) === 0) {
    const supplier = await db.supplier.create({
      data: { businessId, name: "Distribuciones Andinas", phone: "3005550101", email: "ventas@distribuciones.test", notes: "Proveedor de productos de mostrador" },
    });
    const products = await Promise.all([
      db.product.create({ data: { businessId, sku: "CAF-001", name: "Café premium 500 g", category: "Alimentos", cost: 18000, price: 28000, stock: 14, minStock: 6 } }),
      db.product.create({ data: { businessId, sku: "TER-002", name: "Termo inoxidable", category: "Accesorios", cost: 22000, price: 42000, stock: 4, minStock: 5 } }),
      db.product.create({ data: { businessId, sku: "ASE-001", name: "Asesoría personalizada", type: "SERVICE", category: "Servicios", cost: 0, price: 65000, stock: 0, minStock: 0, unit: "hora" } }),
    ]);
    await db.supplierProduct.createMany({ data: products.slice(0, 2).map((product) => ({ businessId, supplierId: supplier.id, productId: product.id })) });
    await Promise.all(products.slice(0, 2).map((product) => db.inventoryMovement.create({
      data: { businessId, productId: product.id, userId: user!.id, supplierId: supplier.id, type: "INITIAL", quantity: product.stock, stockBefore: 0, stockAfter: product.stock, unitCost: product.cost, note: "Inventario inicial" },
    })));
  }

  if ((await db.customer.count({ where: { businessId } })) === 0) {
    await db.customer.createMany({ data: [
      { businessId, name: "Cliente mostrador", phone: "3001234567", notes: "Prefiere pago por transferencia" },
      { businessId, name: "María Gómez", phone: "3015550188", email: "maria@example.com" },
    ] });
  }

  if ((await db.product.count({ where: { businessId, type: "INPUT" } })) === 0) {
    const inputs = await Promise.all([
      db.product.create({ data: { businessId, sku: "INS-VASO-9", name: "Vaso 9 oz", type: "INPUT", category: "Empaque", unit: "unidad", cost: 250, price: 0, stock: 100, minStock: 20 } }),
      db.product.create({ data: { businessId, sku: "INS-TAPA-9", name: "Tapa 9 oz", type: "INPUT", category: "Empaque", unit: "unidad", cost: 120, price: 0, stock: 100, minStock: 20 } }),
      db.product.create({ data: { businessId, sku: "INS-PITILLO", name: "Pitillo", type: "INPUT", category: "Empaque", unit: "unidad", cost: 50, price: 0, stock: 100, minStock: 20 } }),
    ]);
    for (const input of inputs) {
      await db.inventoryMovement.create({ data: { businessId, productId: input.id, userId: user.id, type: "INITIAL", quantity: input.stock, stockBefore: 0, stockAfter: input.stock, unitCost: input.cost, note: "Inventario inicial de prueba" } });
    }
    const parent = await db.product.create({ data: { businessId, sku: "GRA-009", name: "Granizado 9 oz", type: "PRODUCT", category: "Bebidas", unit: "unidad", cost: 1200, price: 8000, stock: 0, minStock: 0, trackStock: false } });
    await db.productInput.createMany({ data: inputs.map((input) => ({ businessId, productId: parent.id, inputId: input.id, quantity: 1 })) });
    await db.productVariant.createMany({ data: ["Gulupa", "Fresa", "Maracuyá"].map((flavor) => ({
      businessId,
      productId: parent.id,
      sku: `GRA-009-${flavor.slice(0, 3).toUpperCase()}`,
      attributesJson: JSON.stringify([{ name: "Sabor", value: flavor }]),
      attributeSignature: createHash("sha256").update(`sabor:${flavor.toLowerCase()}`).digest("hex"),
      price: flavor === "Fresa" ? 8500 : null,
      trackStock: false,
    })) });
  }

  console.log(`Datos iniciales listos para ${user.business.name}. Usuario: ${email}. Administración global: ${platformEmail ? "configurada" : "omitida (faltan variables explícitas)"}`);
}

main().finally(() => db.$disconnect());
