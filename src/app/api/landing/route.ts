import { withAuthorization } from "@/lib/authorization";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { AppError } from "@/lib/errors";
import { landingError, landingJson, requireLandingAdmin } from "@/lib/landing";
import { landingSettingsSchema } from "@/lib/landing-validation";
import { parseVariantAttributes } from "@/lib/product-variants";

async function handleGET() {
  try {
    const session = await requireLandingAdmin();
    const [page, products] = await Promise.all([
      db.landingPage.findUnique({ where: { businessId: session.businessId } }),
      db.product.findMany({ where: { businessId: session.businessId, type: { in: ["PRODUCT", "SERVICE"] } }, orderBy: { name: "asc" },
        select: { id: true, name: true, category: true, active: true, landingProduct: { include: { images: { orderBy: { createdAt: "asc" } } } } } }),
    ]);
    return landingJson({ page: page ? { slug: page.slug, enabled: page.enabled, whatsapp: page.whatsapp,
      brandName: page.brandName ?? "", offerSummary: page.offerSummary ?? "", targetAudience: page.targetAudience ?? "",
      priceSummary: page.priceSummary ?? "", mainBenefit: page.mainBenefit ?? "", differentiator: page.differentiator ?? "",
      trafficSource: page.trafficSource ?? "", conversionGoal: page.conversionGoal ?? "", primaryColor: page.primaryColor || "#263b36", buttonColor: page.buttonColor || "#263b36", contactInfo: page.contactInfo || "", logoUrl: page.logoPath ? "/api/landing/appearance?kind=logo&v=" + page.updatedAt.getTime() : null, bannerUrl: page.bannerPath ? "/api/landing/appearance?kind=banner&v=" + page.updatedAt.getTime() : null } : null,
      publicBaseUrl: process.env.LANDING_PUBLIC_BASE_URL?.replace(/\/$/, "") || null,
      products: products.map((product) => ({ id: product.id, name: product.name, category: product.category, active: product.active,
        selected: product.landingProduct?.selected ?? false, extraDescription: product.landingProduct?.extraDescription ?? "",
        attributes: parseVariantAttributes(product.landingProduct?.attributesJson ?? "[]"),
        images: product.landingProduct?.images.map((image) => ({ id: image.id, url: `/api/landing/products/${product.id}/images/${image.id}` })) ?? [] })),
    });
  } catch (error) { return landingError(error); }
}
async function handlePUT(request: Request) {
  try {
    const session = await requireLandingAdmin();
    const input = landingSettingsSchema.parse(await request.json());
    const page = await db.$transaction(async (tx) => {
      if (await tx.landingPage.count({ where: { slug: input.slug, businessId: { not: session.businessId } } })) throw new AppError("Esta dirección ya está en uso.", 409, "SLUG_TAKEN");
      const result = await tx.landingPage.upsert({ where: { businessId: session.businessId }, create: { ...input, businessId: session.businessId }, update: input });
      await writeAudit(tx, { businessId: session.businessId, userId: session.userId, action: "UPDATE", entity: "LANDING_PAGE", entityId: result.id, summary: "Actualizó la configuración de su landing page" });
      return result;
    });
    return landingJson({ slug: page.slug, enabled: page.enabled, whatsapp: page.whatsapp,
      brandName: page.brandName ?? "", offerSummary: page.offerSummary ?? "", targetAudience: page.targetAudience ?? "",
      priceSummary: page.priceSummary ?? "", mainBenefit: page.mainBenefit ?? "", differentiator: page.differentiator ?? "",
      trafficSource: page.trafficSource ?? "", conversionGoal: page.conversionGoal ?? "", primaryColor: page.primaryColor || "#263b36", buttonColor: page.buttonColor || "#263b36", contactInfo: page.contactInfo || "", logoUrl: page.logoPath ? "/api/landing/appearance?kind=logo&v=" + page.updatedAt.getTime() : null, bannerUrl: page.bannerPath ? "/api/landing/appearance?kind=banner&v=" + page.updatedAt.getTime() : null });
  } catch (error) { return landingError(error); }
}


export const GET = withAuthorization("/api/landing", "GET", handleGET);
export const PUT = withAuthorization("/api/landing", "PUT", handlePUT);
