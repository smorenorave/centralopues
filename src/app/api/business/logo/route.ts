import { NextResponse } from "next/server";
import { writeAudit } from "@/lib/audit";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { apiError, AppError } from "@/lib/errors";
import { readTenantMedia, removeTenantMedia, storePendingImage } from "@/lib/media";
import { enqueueJob, processJobNow } from "@/lib/jobs";

export const runtime = "nodejs";

export async function GET() {
  try {
    const session = await requireSession();
    const business = await db.business.findFirst({ where: { id: session.businessId, active: true }, select: { logoPath: true } });
    if (!business?.logoPath) throw new AppError("Logo no encontrado.", 404, "NOT_FOUND");
    let image: Buffer;
    try { image = await readTenantMedia(session.businessId, business.logoPath); }
    catch { throw new AppError("Logo no encontrado.", 404, "NOT_FOUND"); }
    return new NextResponse(new Uint8Array(image), { headers: { "Content-Type": "image/webp", "Content-Length": String(image.byteLength), "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" } });
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: Request) {
  let sourcePath: string | null = null;
  let businessId: string | null = null;
  try {
    const session = await requireSession();
    businessId = session.businessId;
    if (session.role !== "ADMIN") throw new AppError("Solo un administrador puede cambiar el logo.", 403, "FORBIDDEN");
    const business = await db.business.findFirst({ where: { id: session.businessId, active: true }, select: { name: true, logoPath: true } });
    if (!business) throw new AppError("Negocio no encontrado.", 404, "NOT_FOUND");
    const file = (await request.formData()).get("image");
    if (!(file instanceof File)) throw new AppError("Selecciona una imagen.", 422, "IMAGE_REQUIRED");
    sourcePath = await storePendingImage(session.businessId, file);
    const job = await enqueueJob(db, { type: "PROCESS_IMAGE", businessId: session.businessId, payload: { entity: "BUSINESS", sourcePath, previousPath: business.logoPath, userId: session.userId, maxDimension: 800 }, runAt: new Date(Date.now() + 30_000), maxAttempts: 3 });
    const completed = await processJobNow(job.id);
    return NextResponse.json({ jobId: completed.id, status: completed.status }, { status: completed.status === "COMPLETED" ? 200 : 202 });
  } catch (error) {
    if (sourcePath && businessId) await removeTenantMedia(businessId, sourcePath);
    return apiError(error);
  }
}

export async function DELETE() {
  try {
    const session = await requireSession();
    if (session.role !== "ADMIN") throw new AppError("Solo un administrador puede cambiar el logo.", 403, "FORBIDDEN");
    const business = await db.business.findFirst({ where: { id: session.businessId, active: true }, select: { name: true, logoPath: true } });
    if (!business) throw new AppError("Negocio no encontrado.", 404, "NOT_FOUND");
    await db.$transaction(async (tx) => {
      await tx.business.update({ where: { id: session.businessId }, data: { logoPath: null } });
      await writeAudit(tx, { businessId: session.businessId, userId: session.userId, action: "DELETE_LOGO", entity: "BUSINESS", entityId: session.businessId, summary: `Eliminó el logo de ${business.name}` });
    });
    await removeTenantMedia(session.businessId, business.logoPath);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError(error);
  }
}
