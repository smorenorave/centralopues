import { withAuthorization } from "@/lib/authorization";
import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { apiError, AppError } from "@/lib/errors";
import { enqueueJob, processJobNow } from "@/lib/jobs";
import { readTenantMedia, removeTenantMedia, storePendingImage } from "@/lib/media";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string; variantId: string }> };

async function handleGET(_: Request, context: Context) {
  try {
    const session = await requireSession(); const { id, variantId } = await context.params;
    const variant = await db.productVariant.findFirst({ where: { id: variantId, productId: id, businessId: session.businessId }, select: { imagePath: true } });
    if (!variant?.imagePath) throw new AppError("Imagen no encontrada.", 404, "NOT_FOUND");
    let image: Buffer; try { image = await readTenantMedia(session.businessId, variant.imagePath); } catch { throw new AppError("Imagen no encontrada.", 404, "NOT_FOUND"); }
    return new NextResponse(new Uint8Array(image), { headers: { "Content-Type": "image/webp", "Content-Length": String(image.byteLength), "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" } });
  } catch (error) { return apiError(error); }
}

async function handlePOST(request: Request, context: Context) {
  let sourcePath: string | null = null; let businessId: string | null = null;
  try {
    const session = await requireSession(); businessId = session.businessId; const { id, variantId } = await context.params;
    const exists = await db.productVariant.count({ where: { id: variantId, productId: id, businessId: session.businessId, active: true } });
    if (!exists) throw new AppError("Variante no encontrada.", 404, "NOT_FOUND");
    const formData = await request.formData(); const file = formData.get("image");
    if (!(file instanceof File)) throw new AppError("Selecciona una imagen.", 422, "IMAGE_REQUIRED");
    sourcePath = await storePendingImage(session.businessId, file);
    const job = await db.$transaction(async (tx) => {
      const claimed = await tx.productVariant.updateMany({ where: { id: variantId, productId: id, businessId: session.businessId, active: true }, data: { imageRevision: { increment: 1 } } });
      if (claimed.count !== 1) throw new AppError("Variante no encontrada.", 404, "NOT_FOUND");
      const current = await tx.productVariant.findUniqueOrThrow({ where: { id: variantId }, select: { imagePath: true, imageRevision: true } });
      return enqueueJob(tx, { type: "PROCESS_IMAGE", businessId: session.businessId, payload: { entity: "VARIANT", entityId: variantId, productId: id, revision: current.imageRevision, sourcePath, previousPath: current.imagePath, userId: session.userId }, runAt: new Date(Date.now() + 30_000), maxAttempts: 3 });
    });
    const completed = await processJobNow(job.id);
    return NextResponse.json({ jobId: completed.id, status: completed.status }, { status: completed.status === "COMPLETED" ? 200 : 202 });
  } catch (error) { if (sourcePath && businessId) await removeTenantMedia(businessId, sourcePath); return apiError(error); }
}

async function handleDELETE(_: Request, context: Context) {
  try {
    const session = await requireSession(); const { id, variantId } = await context.params;
    const variant = await db.productVariant.findFirst({ where: { id: variantId, productId: id, businessId: session.businessId, active: true }, select: { imagePath: true } });
    if (!variant) throw new AppError("Variante no encontrada.", 404, "NOT_FOUND");
    await db.$transaction(tx=>tx.productVariant.update({ where: { id: variantId }, data: { imagePath: null, imageRevision: { increment: 1 } } }));
    await removeTenantMedia(session.businessId, variant.imagePath);
    return NextResponse.json({ ok: true });
  } catch (error) { return apiError(error); }
}

export const GET = withAuthorization("/api/products/[id]/variants/[variantId]/image", "GET", handleGET);
export const POST = withAuthorization("/api/products/[id]/variants/[variantId]/image", "POST", handlePOST);
export const DELETE = withAuthorization("/api/products/[id]/variants/[variantId]/image", "DELETE", handleDELETE);
