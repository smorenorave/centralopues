import { createHash } from "node:crypto";
import type { Prisma } from "@/generated/prisma-client";
import { getPromotionalPrice, type PromotionLinkValue } from "./promotions";

export type VariantAttribute = { name: string; value: string };

export function normalizeVariantAttributes(attributes: VariantAttribute[]) {
  return attributes
    .map((attribute) => ({ name: attribute.name.trim(), value: attribute.value.trim() }))
    .filter((attribute) => attribute.name && attribute.value)
    .sort((a, b) => a.name.localeCompare(b.name, "es", { sensitivity: "base" }));
}

export function variantAttributeSignature(attributes: VariantAttribute[], fallbackName?: string | null) {
  const normalized = normalizeVariantAttributes(attributes);
  const identity = normalized.length
    ? normalized.map((item) => [item.name.toLocaleLowerCase("es"), item.value.toLocaleLowerCase("es")])
    : [["nombre", fallbackName?.trim().toLocaleLowerCase("es") ?? ""]];
  return createHash("sha256").update(JSON.stringify(identity)).digest("hex");
}

export function parseVariantAttributes(value: string): VariantAttribute[] {
  try {
    const parsed = JSON.parse(value) as unknown;
    if (Array.isArray(parsed)) return normalizeVariantAttributes(parsed as VariantAttribute[]);
    if (parsed && typeof parsed === "object") return normalizeVariantAttributes(Object.entries(parsed).map(([name, item]) => ({ name, value: String(item) })));
  } catch {}
  return [];
}

export function variantLabel(attributes: VariantAttribute[], customName?: string | null) {
  return customName?.trim() || attributes.map((attribute) => `${attribute.name}: ${attribute.value}`).join(" · ") || "Variante";
}

export function variantDisplayName(productName: string, label: string) {
  const normalizedProduct = productName.trim().toLocaleLowerCase("es");
  const normalizedLabel = label.trim().toLocaleLowerCase("es");
  return normalizedLabel.startsWith(normalizedProduct) ? label : `${productName} · ${label}`;
}

type ProductBase = {
  id: string; name: string; sku: string; category: string | null; brand?: string | null; barcode?: string | null;
  description: string | null; features?: string | null; imagePath: string | null; updatedAt: Date;
  unit: string; cost: Prisma.Decimal; price: Prisma.Decimal; taxRate?: Prisma.Decimal; weight?: Prisma.Decimal | null;
  showInCatalog: boolean; showInSales: boolean; promotionLinks?: PromotionLinkValue[];
  recipeInputs?: Array<{ quantity: Prisma.Decimal; input: { id: string; name: string; sku: string; unit: string } }>;
};

type VariantBase = {
  id: string; sku: string; barcode: string | null; name: string | null; attributesJson: string; description: string | null;
  imagePath: string | null; updatedAt: Date; cost: Prisma.Decimal | null; price: Prisma.Decimal | null; taxRate: Prisma.Decimal | null;
  weight: Prisma.Decimal | null; stock: Prisma.Decimal; minStock: Prisma.Decimal; trackStock: boolean; inheritsRecipe: boolean; active: boolean;
  promotionLinks?: PromotionLinkValue[];
  recipeInputs?: Array<{ quantity: Prisma.Decimal; input: { id: string; name: string; sku: string; unit: string } }>;
};

export function serializeVariant(product: ProductBase, variant: VariantBase) {
  const attributes = parseVariantAttributes(variant.attributesJson);
  const displayLabel = variantLabel(attributes, variant.name);
  const originalPrice = Number(variant.price ?? product.price);
  const pricing = getPromotionalPrice(originalPrice, variant.promotionLinks ?? [], product.promotionLinks ?? []);
  const effectiveInputs = variant.inheritsRecipe ? product.recipeInputs ?? [] : variant.recipeInputs ?? [];
  return {
    id: variant.id,
    productId: product.id,
    variantId: variant.id,
    sku: variant.sku,
    barcode: variant.barcode,
    name: variantDisplayName(product.name, displayLabel),
    variantName: displayLabel,
    attributes,
    type: "PRODUCT" as const,
    category: product.category,
    brand: product.brand ?? null,
    description: variant.description ?? product.description,
    features: product.features ?? null,
    imageUrl: variant.imagePath
      ? `/api/products/${product.id}/variants/${variant.id}/image?v=${variant.updatedAt.getTime()}`
      : product.imagePath ? `/api/products/${product.id}/image?v=${product.updatedAt.getTime()}` : null,
    ownImageUrl: variant.imagePath ? `/api/products/${product.id}/variants/${variant.id}/image?v=${variant.updatedAt.getTime()}` : null,
    unit: product.unit,
    cost: Number(variant.cost ?? product.cost),
    ownCost: variant.cost == null ? null : Number(variant.cost),
    originalPrice,
    ownPrice: variant.price == null ? null : Number(variant.price),
    price: pricing.price,
    promotion: pricing.promotion,
    taxRate: Number(variant.taxRate ?? product.taxRate ?? 0),
    ownTaxRate: variant.taxRate == null ? null : Number(variant.taxRate),
    weight: variant.weight == null ? (product.weight == null ? null : Number(product.weight)) : Number(variant.weight),
    ownWeight: variant.weight == null ? null : Number(variant.weight),
    stock: Number(variant.stock),
    minStock: Number(variant.minStock),
    trackStock: variant.trackStock,
    active: variant.active,
    inputs: effectiveInputs.map((link) => ({ ...link.input, quantity: Number(link.quantity) })),
    ownInputs: variant.recipeInputs?.map((link) => ({ ...link.input, quantity: Number(link.quantity) })) ?? [],
    inherited: {
      price: variant.price == null,
      cost: variant.cost == null,
      taxRate: variant.taxRate == null,
      description: variant.description == null,
      image: variant.imagePath == null,
      weight: variant.weight == null,
      inputs: variant.inheritsRecipe,
    },
  };
}
