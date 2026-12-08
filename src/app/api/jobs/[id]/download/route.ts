import { withAuthorization } from "@/lib/authorization";
import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { apiError, AppError } from "@/lib/errors";
import { readTenantMedia } from "@/lib/media";
import { assertJobAccess } from "@/lib/job-access";

async function handleGET(_: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession();
    const { id } = await context.params;
    const job = await db.backgroundJob.findFirst({
      where: { id, businessId: session.businessId, status: "COMPLETED" },
      select: { resultPath: true, resultMime: true, resultFilename: true, payloadJson:true },
    });
    if (!job?.resultPath) throw new AppError("El archivo todavía no está disponible.", 404, "JOB_FILE_NOT_FOUND");
    assertJobAccess(session,job.payloadJson);
    const file = await readTenantMedia(session.businessId, job.resultPath);
    const safeName = (job.resultFilename ?? "archivo").replace(/[\r\n"]/g, "_");
    return new NextResponse(new Uint8Array(file), {
      headers: {
        "content-type": job.resultMime ?? "application/octet-stream",
        "content-disposition": `attachment; filename="${safeName}"`,
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
      },
    });
  } catch (error) { return apiError(error); }
}

export const GET = withAuthorization("/api/jobs/[id]/download", "GET", handleGET);
