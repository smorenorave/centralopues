import { withAuthorization } from "@/lib/authorization";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { landingError, landingJson, requireLandingAdmin, noStore } from "@/lib/landing";
import { readTenantMedia, removeTenantMedia } from "@/lib/media";
import { writeAudit } from "@/lib/audit";
type Context = { params: Promise<{ id: string; imageId: string }> };
async function handleGET(_request: Request, { params }: Context) {
  try {
    const session = await requireLandingAdmin(); const { id, imageId } = await params;
    const image = await db.landingImage.findFirst({ where: { id: imageId, productId: id, businessId: session.businessId } });
    if (!image) throw new AppError("Imagen no encontrada.", 404);
    const buffer = await readTenantMedia(session.businessId, image.path).catch(() => null);
    if (!buffer) throw new AppError("Imagen no encontrada.", 404);
    return new Response(new Uint8Array(buffer), { headers: { ...noStore, "Content-Type": "image/webp" } });
  } catch (error) { return landingError(error); }
}
async function handleDELETE(_request: Request, { params }: Context) {
  try {
    const session = await requireLandingAdmin(); const { id, imageId } = await params;
    const image = await db.$transaction(async (tx) => {
      const found = await tx.landingImage.findFirst({ where: { id: imageId, productId: id, businessId: session.businessId } });
      if (!found) throw new AppError("Imagen no encontrada.", 404);
      await tx.landingImage.delete({ where: { id: found.id } });
      await writeAudit(tx, { businessId: session.businessId, userId: session.userId, action: "DELETE", entity: "LANDING_IMAGE", entityId: found.id, summary: "Eliminó una imagen de su landing page" });
      return found;
    });
    await removeTenantMedia(session.businessId, image.path);
    return landingJson({ ok: true });
  } catch (error) { return landingError(error); }
}

export const GET = withAuthorization("/api/landing/products/[id]/images/[imageId]", "GET", handleGET);
export const DELETE = withAuthorization("/api/landing/products/[id]/images/[imageId]", "DELETE", handleDELETE);
