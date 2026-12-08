import { withAuthorization } from "@/lib/authorization";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { landingError, landingJson, noStore, requireLandingAdmin } from "@/lib/landing";
import { MAX_IMAGE_BYTES, optimizeImage, readTenantMedia, removeTenantMedia, storeImage } from "@/lib/media";
import { writeAudit } from "@/lib/audit";

function field(request: Request) {
  const kind = new URL(request.url).searchParams.get("kind");
  if (kind !== "logo" && kind !== "banner") throw new AppError("Tipo de imagen inválido.", 422);
  return kind === "logo" ? "logoPath" : "bannerPath";
}
async function handleGET(request: Request) {
  try {
    const session = await requireLandingAdmin();
    const key = field(request);
    const page = await db.landingPage.findUnique({ where: { businessId: session.businessId } });
    if (!page?.[key]) throw new AppError("Imagen no disponible.", 404);
    return new Response(new Uint8Array(await readTenantMedia(session.businessId, page[key]!)), { headers: { ...noStore, "Content-Type": "image/webp" } });
  } catch (error) { return landingError(error); }
}
async function change(request: Request, remove: boolean) {
  let uploaded: string | null = null;
  let owner: string | null = null;
  try {
    const session = await requireLandingAdmin(); owner = session.businessId;
    const key = field(request);
    const page = await db.landingPage.findUnique({ where: { businessId: owner } });
    if (!page) throw new AppError("Guarda primero la configuración de tu página.", 422);
    if (!remove) {
      if (Number(request.headers.get("content-length")) > MAX_IMAGE_BYTES + 65536) throw new AppError("La imagen debe pesar máximo 5 MB.", 413);
      const file = (await request.formData()).get("image");
      if (!(file instanceof File)) throw new AppError("Selecciona una imagen.", 422);
      uploaded = await storeImage(owner, "landing", await optimizeImage(file, key === "bannerPath" ? 1920 : 800));
    }
    await db.$transaction(async (tx) => {
      // Compare the old path to avoid orphaned files after concurrent uploads.
      const updated = await tx.landingPage.updateMany({ where: { id: page.id, businessId: session.businessId, [key]: page[key] }, data: { [key]: uploaded } });
      if (!updated.count) throw new AppError("La imagen cambió. Actualiza la página e inténtalo de nuevo.", 409);
      await writeAudit(tx, { businessId: session.businessId, userId: session.userId, action: "UPDATE", entity: "LANDING_PAGE", entityId: page.id, summary: "Actualizó la imagen de su landing page" });
    });
    await removeTenantMedia(owner, page[key]);
    return landingJson({ url: uploaded ? "/api/landing/appearance?kind=" + (key === "logoPath" ? "logo" : "banner") + "&v=" + Date.now() : null });
  } catch (error) {
    if (owner && uploaded) await removeTenantMedia(owner, uploaded);
    return landingError(error);
  }
}
export function POST(request: Request) { return change(request, false); }
export function DELETE(request: Request) { return change(request, true); }

export const GET = withAuthorization("/api/landing/appearance", "GET", handleGET);
