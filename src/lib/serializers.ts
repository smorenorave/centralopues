import type { Prisma } from "@/generated/prisma-client";
import { getPromotionalPrice, type PromotionLinkValue } from "./promotions";
import { serializeVariant } from "./product-variants";

export const numberValue = (value: Prisma.Decimal | number | string) => Number(value);

type SerializableVariant = {
  id: string; sku: string; barcode: string | null; name: string | null; attributesJson: string; description: string | null;
  imagePath: string | null; updatedAt: Date; cost: Prisma.Decimal | null; price: Prisma.Decimal | null; taxRate: Prisma.Decimal | null;
    weight: Prisma.Decimal | null; stock: Prisma.Decimal; minStock: Prisma.Decimal; trackStock: boolean; inheritsRecipe: boolean; active: boolean;
  promotionLinks?: PromotionLinkValue[];
};

export type SerializedProduct = {
  id: string;
  type: string;
  variants: ReturnType<typeof serializeVariant>[];
  [key: string]: unknown;
};

export function serializeProduct<T extends {
  id: string; sku: string; name: string; type: string; category: string | null; brand?: string | null; barcode?: string | null;
  description: string | null; features?: string | null; imagePath: string | null; updatedAt: Date; unit: string;
  cost: Prisma.Decimal; price: Prisma.Decimal; taxRate?: Prisma.Decimal; weight?: Prisma.Decimal | null;
  stock: Prisma.Decimal; minStock: Prisma.Decimal; trackStock: boolean; showInCatalog: boolean; showInSales: boolean; active: boolean;
  promotionLinks?: PromotionLinkValue[];
  recipeInputs?: Array<{ quantity: Prisma.Decimal; input: { id: string; name: string; sku: string; unit: string } }>;
  productVariants?: SerializableVariant[];
}>(product: T): SerializedProduct {
  const originalPrice = numberValue(product.price);
  const pricing = getPromotionalPrice(originalPrice, product.promotionLinks ?? []);
  return {
    ...product,
    productId: product.id,
    variantId: null,
    imagePath: undefined,
    imageUrl: product.imagePath ? `/api/products/${product.id}/image?v=${product.updatedAt.getTime()}` : null,
    cost: numberValue(product.cost),
    ownPrice: originalPrice,
    originalPrice,
    price: pricing.price,
    promotion: pricing.promotion,
    taxRate: Number(product.taxRate ?? 0),
    weight: product.weight == null ? null : Number(product.weight),
    stock: numberValue(product.stock),
    minStock: numberValue(product.minStock),
    inputs: product.recipeInputs?.map((link) => ({ ...link.input, quantity: numberValue(link.quantity) })) ?? [],
    variants: product.productVariants?.map((variant) => serializeVariant(product, variant)) ?? [],
    productVariants: undefined,
    recipeInputs: undefined,
    promotionLinks: undefined,
  } as unknown as SerializedProduct;
}
