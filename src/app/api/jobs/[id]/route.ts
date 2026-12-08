import { withAuthorization } from "@/lib/authorization";
import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { apiError } from "@/lib/errors";
import { assertJobAccess } from "@/lib/job-access";

async function handleGET(_: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession();
    const { id } = await context.params;
    const job = await db.backgroundJob.findFirst({
      where: { id, businessId: session.businessId },
      select: { id: true, status: true, resultJson: true, resultPath: true, resultFilename: true, lastError: true, payloadJson:true },
    });
    if (!job) return NextResponse.json({ error: "Tarea no encontrada." }, { status: 404 });
    assertJobAccess(session,job.payloadJson);
    let result: Record<string, unknown> | null = null;
    if (job.resultJson) {
      try { result = JSON.parse(job.resultJson) as Record<string, unknown>; }
      catch { result = null; }
    }
    return NextResponse.json({
      id: job.id,
      status: job.status,
      result,
      downloadUrl: job.status === "COMPLETED" && job.resultPath ? `/api/jobs/${job.id}/download` : null,
      filename: job.resultFilename,
      error: job.status === "FAILED" ? "La tarea no pudo completarse. Puedes volver a intentarlo." : null,
    });
  } catch (error) { return apiError(error); }
}

export const GET = withAuthorization("/api/jobs/[id]", "GET", handleGET);
