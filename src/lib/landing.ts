import { NextResponse } from "next/server";
import { db } from "./db";
import { can } from "./access-policy";
import { requireSession } from "./auth";
import { apiError, AppError } from "./errors";
import { getPromotionalPrice } from "./promotions";
import { parseVariantAttributes, serializeVariant } from "./product-variants";
import { landingSlug } from "./landing-validation";
import type { PublicLanding, PublicProduct } from "../../packages/landing-contract";

export const noStore = { "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff" };
export function landingJson(value: unknown, status = 200) { return NextResponse.json(value, { status, headers: noStore }); }
export async function landingError(error: unknown) {
  const response = await apiError(error);
  Object.entries(noStore).forEach(([key, value]) => response.headers.set(key, value));
  return response;
}
export async function requireLandingAdmin() {
  const session = await requireSession();
  if (!can(session,"landing.read")) throw new AppError("Solo un administrador puede configurar la página.", 403, "FORBIDDEN");
  return session;
}
export async function activeLanding(slug: string) {
  if (!landingSlug.safeParse(slug).success || slug !== slug.toLowerCase()) throw new AppError("Página no disponible.", 404, "NOT_FOUND");
  const page = await db.landingPage.findFirst({
    where: { slug, enabled: true, business: { active: true, deletedAt: null, status: "ACTIVE" } },
    include: { business: { select: { name: true, currency: true, logoPath: true, updatedAt: true } } },
  });
  if (!page) throw new AppError("Página no disponible.", 404, "NOT_FOUND");
  return page;
}
export const publicProductInclude = {
  promotionLinks: { include: { promotion: true } },
  productVariants: { where: { active: true }, include: { promotionLinks: { include: { promotion: true } } }, orderBy: { createdAt: "asc" as const } },
  landingProduct: { include: { images: { orderBy: { createdAt: "asc" as const } } } },
} as const;
export async function publishedProducts(businessId: string, productId?: string) {
  return db.product.findMany({
    where: { businessId, ...(productId ? { id: productId } : {}), active: true, type: { in: ["PRODUCT", "SERVICE"] }, landingProduct: { businessId, selected: true } },
    include: publicProductInclude, orderBy: { name: "asc" },
  });
}
export async function publicCatalog(slug: string): Promise<PublicLanding> {
  const page = await activeLanding(slug);
  const products = await publishedProducts(page.businessId);
  if (products.length) {
    const where = { businessId: page.businessId, productId: { in: products.map((p) => p.id) } };
    const [direct, combos] = await Promise.all([
      db.saleItem.groupBy({ by: ["productId"], where: { ...where, sale: { status: "COMPLETED" } }, _sum: { quantity: true } }),
      db.saleComboComponent.groupBy({ by: ["productId"], where: { ...where, saleItem: { sale: { status: "COMPLETED" } } }, _sum: { quantity: true } }),
    ]);
    const units = new Map<string, number>();
    for (const row of [...direct, ...combos]) if (row.productId) units.set(row.productId, (units.get(row.productId) ?? 0) + Number(row._sum.quantity ?? 0));
    products.sort((a, b) => (units.get(b.id) ?? 0) - (units.get(a.id) ?? 0));
  }
  const media = (query: Record<string, string>) => `/api/store/${page.slug}/media?${new URLSearchParams(query)}`;
  return {
    slug: page.slug, name: page.brandName || page.business.name, currency: page.business.currency,
    logoUrl: page.logoPath || page.business.logoPath ? media({ logo: "1", v: Math.max(page.updatedAt.getTime(), page.business.updatedAt.getTime()).toString() }) : null,
    bannerUrl: page.bannerPath ? media({ banner: "1", v: page.updatedAt.getTime().toString() }) : null,
    primaryColor: page.primaryColor || "#263b36", buttonColor: page.buttonColor || "#263b36",
    contactInfo: page.contactInfo || "", whatsapp: page.whatsapp,
    offerSummary: page.offerSummary || "", mainBenefit: page.mainBenefit || "", differentiator: page.differentiator || "",
    products: products.map((product): PublicProduct => {
      const pricing = getPromotionalPrice(Number(product.price), product.promotionLinks);
      const extra = product.landingProduct!;
      return {
        id: product.id, name: product.name, sku: product.sku, category: product.category, brand: product.brand,
        description: product.description, features: product.features, unit: product.unit,
        extraDescription: extra.extraDescription, attributes: parseVariantAttributes(extra.attributesJson),
        images: [...(product.imagePath ? [media({ productId: product.id, v: product.updatedAt.getTime().toString() })] : []), ...extra.images.map((image) => media({ productId: product.id, imageId: image.id }))],
        price: pricing.price, originalPrice: pricing.originalPrice, available: !product.trackStock || Number(product.stock) > 0,
        variants: product.productVariants.map((variant) => {
          const value = serializeVariant(product, variant);
          return { id: value.id, name: value.variantName, sku: value.sku, attributes: value.attributes, description: value.description,
            price: value.price, originalPrice: value.originalPrice, available: !variant.trackStock || Number(variant.stock) > 0,
            imageUrl: variant.imagePath ? media({ productId: product.id, variantId: variant.id, v: variant.updatedAt.getTime().toString() }) : product.imagePath ? media({ productId: product.id, v: product.updatedAt.getTime().toString() }) : null };
        }),
      };
    }),
  };
}

