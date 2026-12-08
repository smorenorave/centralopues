import { withAuthorization } from "@/lib/authorization";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { landingError, landingJson, requireLandingAdmin } from "@/lib/landing";
import { MAX_IMAGE_BYTES, optimizeImage, storeImage, removeTenantMedia } from "@/lib/media";
import { writeAudit } from "@/lib/audit";
async function handlePOST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  let stored: string | null = null; let owner = "";
  try {
    const session = await requireLandingAdmin(); owner = session.businessId; const { id } = await params;
    if (Number(request.headers.get("content-length")) > MAX_IMAGE_BYTES + 65536) throw new AppError("La imagen debe pesar máximo 5 MB.", 413);
    if (!await db.landingProduct.count({ where: { productId: id, businessId: owner } })) throw new AppError("Guarda primero el contenido de este producto.", 404);
    const file = (await request.formData()).get("image");
    if (!(file instanceof File)) throw new AppError("Selecciona una imagen.", 422);
    stored = await storeImage(owner, "landing", await optimizeImage(file));
    const path = stored;
    const image = await db.$transaction(async (tx) => {
      // Lock this product before counting, so concurrent uploads cannot exceed the limit.
      await tx.landingProduct.update({ where: { productId_businessId: { productId: id, businessId: owner } }, data: { updatedAt: new Date() } });
      if (await tx.landingImage.count({ where: { productId: id, businessId: owner } }) >= 8) throw new AppError("Puedes agregar hasta 8 imágenes por producto.", 422);
      const result = await tx.landingImage.create({ data: { businessId: owner, productId: id, path } });
      await writeAudit(tx, { businessId: owner, userId: session.userId, action: "CREATE", entity: "LANDING_IMAGE", entityId: result.id, summary: "Agregó una imagen exclusiva de su landing page" });
      return result;
    });
    stored = null;
    return landingJson({ id: image.id, url: `/api/landing/products/${id}/images/${image.id}` }, 201);
  } catch (error) { if (stored) await removeTenantMedia(owner, stored); return landingError(error); }
}

export const POST = withAuthorization("/api/landing/products/[id]/images", "POST", handlePOST);
