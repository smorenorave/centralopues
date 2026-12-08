import { withAuthorization } from "@/lib/authorization";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { writeAudit } from "@/lib/audit";
import { landingProductSchema } from "@/lib/landing-validation";
import { landingError, landingJson, requireLandingAdmin } from "@/lib/landing";
async function handlePATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireLandingAdmin(); const { id } = await params;
    const input = landingProductSchema.parse(await request.json());
    await db.$transaction(async (tx) => {
      if (!await tx.landingPage.count({ where: { businessId: session.businessId } })) throw new AppError("Guarda primero la configuración de la página.", 422);
      if (!await tx.product.count({ where: { id, businessId: session.businessId, type: { in: ["PRODUCT", "SERVICE"] } } })) throw new AppError("Producto no encontrado.", 404);
      const data = { selected: input.selected, extraDescription: input.extraDescription, attributesJson: JSON.stringify(input.attributes) };
      await tx.landingProduct.upsert({ where: { productId_businessId: { productId: id, businessId: session.businessId } },
        create: { ...data, productId: id, businessId: session.businessId }, update: data });
      await writeAudit(tx, { businessId: session.businessId, userId: session.userId, action: "UPDATE", entity: "LANDING_PRODUCT", entityId: id, summary: "Actualizó el contenido comercial de un producto" });
    });
    return landingJson({ ok: true });
  } catch (error) { return landingError(error); }
}

export const PATCH = withAuthorization("/api/landing/products/[id]", "PATCH", handlePATCH);
