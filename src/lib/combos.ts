import { Prisma } from "@/generated/prisma-client";
import { isScheduledActive } from "@/lib/promotions";
import { parseVariantAttributes, variantLabel } from "@/lib/product-variants";

export const comboInclude = {
  items: {
    include: {
      product: { select: { id: true, name: true, sku: true, price: true, cost: true, stock: true, trackStock: true, type: true, active: true, imagePath: true, updatedAt: true, recipeInputs: { include: { input: true } } } },
      variant: { include: { recipeInputs: { include: { input: true } } } },
    },
    orderBy: { createdAt: "asc" as const },
  },
} satisfies Prisma.ComboInclude;

export type ComboWithItems = Prisma.ComboGetPayload<{ include: typeof comboInclude }>;

export function serializeCombo(combo: ComboWithItems) {
  return {
    ...combo,
    imagePath: null,
    imageUrl: combo.imagePath ? `/api/combos/${combo.id}/image?v=${combo.updatedAt.getTime()}` : null,
    automaticImageUrls: combo.items.flatMap((item) => {
      if (item.variant?.imagePath) return [`/api/products/${item.productId}/variants/${item.variant.id}/image?v=${item.variant.imageRevision}`];
      return item.product.imagePath ? [`/api/products/${item.product.id}/image?v=${item.product.updatedAt.getTime()}`] : [];
    }),
    price: Number(combo.price),
    effective: isScheduledActive(combo),
    items: combo.items.map((item) => {
      const variantName = item.variant ? variantLabel(parseVariantAttributes(item.variant.attributesJson), item.variant.name) : null;
      const imageUrl = item.variant?.imagePath
        ? `/api/products/${item.productId}/variants/${item.variant.id}/image?v=${item.variant.imageRevision}`
        : item.product.imagePath ? `/api/products/${item.product.id}/image?v=${item.product.updatedAt.getTime()}` : null;
      return {
        ...item,
        quantity: Number(item.quantity),
        product: {
          ...item.product,
          id: item.variant?.id ?? item.product.id,
          productId: item.product.id,
          variantId: item.variant?.id ?? null,
          name: variantName ? `${item.product.name} · ${variantName}` : item.product.name,
          sku: item.variant?.sku ?? item.product.sku,
          imagePath: null,
          imageUrl,
          price: Number(item.variant?.price ?? item.product.price),
          cost: Number(item.variant?.cost ?? item.product.cost),
          stock: Number(item.variant?.stock ?? item.product.stock),
          trackStock: item.variant?.trackStock ?? item.product.trackStock,
          active: item.product.active && (item.variant?.active ?? true),
          inputs: (item.variant && !item.variant.inheritsRecipe ? item.variant.recipeInputs : item.product.recipeInputs).map((link) => ({ id: link.input.id, name: link.input.name, sku: link.input.sku, unit: link.input.unit, quantity: Number(link.quantity) })),
        },
        variant: undefined,
      };
    }),
  };
}
