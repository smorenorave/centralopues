import { createCatalogPdf, type CatalogPdfProduct } from "./catalog-pdf";
import { db } from "./db";
import { AppError } from "./errors";
import { getPromotionalPrice, isScheduledActive } from "./promotions";
import { parseVariantAttributes, variantLabel } from "./product-variants";
import { allowedSaleTypes } from "./business-preferences";

export type CatalogReportOptions = { category?: string | null; includeOutOfStock?: boolean; sort?: "name" | "category" | "price" };

function safeFilename(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "negocio";
}

export async function generateCatalogReport(businessId: string, options: CatalogReportOptions) {
  const category = options.category?.trim() || null;
  const includeOutOfStock = options.includeOutOfStock === true;
  const sort = options.sort ?? "name";
  if (category && category.length > 80) throw new AppError("Categoría inválida.", 422);
  const preferences = await db.business.findUniqueOrThrow({ where: { id: businessId }, select: { businessMode: true } });
  const allowed = allowedSaleTypes(preferences.businessMode);

  const [business, records, comboRecords] = await Promise.all([
    db.business.findFirst({ where: { id: businessId, active: true, deletedAt: null }, select: { id: true, name: true, currency: true, timezone: true, logoPath: true } }),
    db.product.findMany({
      where: { businessId, active: true, type: { in: allowed }, showInCatalog: true },
      select: { id: true, name: true, sku: true, category: true, description: true, imagePath: true, price: true, stock: true, trackStock: true, promotionLinks: { include: { promotion: true } }, productVariants: { where: { active: true }, select: { id: true, sku: true, name: true, attributesJson: true, description: true, imagePath: true, price: true, stock: true, trackStock: true, promotionLinks: { include: { promotion: true } } } } },
    }),
    db.combo.findMany({ where: { businessId, active: true, deletedAt: null }, include: { items: { include: { product: { select: { type: true, name: true, imagePath: true, price: true, stock: true, trackStock: true } }, variant: { select: { name: true, attributesJson: true, imagePath: true, price: true, stock: true, trackStock: true } } } } } }),
  ]);
  if (!business) throw new AppError("Negocio no encontrado.", 404, "NOT_FOUND");

  const products: CatalogPdfProduct[] = [];
  for (const product of records) {
    if (!product.productVariants.length) {
      const originalPrice = Number(product.price); const pricing = getPromotionalPrice(originalPrice, product.promotionLinks);
      products.push({ id: product.id, name: product.name, sku: product.sku, category: product.category, description: product.description, imagePath: product.imagePath, price: pricing.price, originalPrice, discountPercent: pricing.promotion?.discountPercent ?? null, stock: Number(product.stock), trackStock: product.trackStock, parentName: null, isVariant: false, usesParentPrice: false });
      continue;
    }
    for (const variant of product.productVariants) {
      const originalPrice = Number(variant.price ?? product.price); const pricing = getPromotionalPrice(originalPrice, variant.promotionLinks, product.promotionLinks);
      products.push({ id: variant.id, name: variantLabel(parseVariantAttributes(variant.attributesJson), variant.name), sku: variant.sku, category: product.category, description: variant.description ?? product.description, imagePath: variant.imagePath ?? product.imagePath, price: pricing.price, originalPrice, discountPercent: pricing.promotion?.discountPercent ?? null, stock: Number(variant.stock), trackStock: variant.trackStock, parentName: product.name, isVariant: true, usesParentPrice: false });
    }
  }
  products.push(...comboRecords.filter((combo) => isScheduledActive(combo) && combo.items.every((item) => allowed.includes((item.product as { type?: string }).type ?? "PRODUCT"))).map((combo): CatalogPdfProduct => {
    const tracked = combo.items.filter((item) => item.variant?.trackStock ?? item.product.trackStock);
    const originalPrice = combo.items.reduce((sum, item) => sum + Number(item.variant?.price ?? item.product.price) * Number(item.quantity), 0);
    return { id: `combo:${combo.id}`, name: combo.name, sku: `COMBO-${combo.id.slice(-6).toUpperCase()}`, category: "Combos", description: [combo.description, combo.items.map((item) => `${Number(item.quantity)} × ${item.product.name}${item.variant ? ` · ${variantLabel(parseVariantAttributes(item.variant.attributesJson), item.variant.name)}` : ""}`).join(" · ")].filter(Boolean).join(" — "), imagePath: combo.imagePath, imagePaths: combo.items.flatMap((item) => item.variant?.imagePath ? [item.variant.imagePath] : item.product.imagePath ? [item.product.imagePath] : []), price: Number(combo.price), originalPrice, discountPercent: originalPrice > Number(combo.price) ? Math.round((1 - Number(combo.price) / originalPrice) * 10000) / 100 : null, stock: tracked.length ? Math.max(0, Math.floor(Math.min(...tracked.map((item) => Number(item.variant?.stock ?? item.product.stock) / Number(item.quantity))))) : 0, trackStock: tracked.length > 0, parentName: null, isVariant: false, usesParentPrice: false, isCombo: true };
  }));
  const filteredProducts = products.filter((product) => (!category || product.category === category) && (includeOutOfStock || !product.trackStock || product.stock > 0));

  filteredProducts.sort((a, b) => {
    if (sort === "price") return a.price - b.price || a.name.localeCompare(b.name, "es");
    if (sort === "category") return (a.category ?? "").localeCompare(b.category ?? "", "es") || a.name.localeCompare(b.name, "es");
    return (a.parentName ? `${a.parentName} ${a.name}` : a.name).localeCompare(b.parentName ? `${b.parentName} ${b.name}` : b.name, "es");
  });

  return { pdf: await createCatalogPdf(business, filteredProducts, category), filename: `catalogo-${safeFilename(business.name)}.pdf`, count: filteredProducts.length };
}
