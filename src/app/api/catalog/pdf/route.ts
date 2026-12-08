import { withAuthorization } from "@/lib/authorization";
import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { apiError, AppError } from "@/lib/errors";
import { enqueueJob } from "@/lib/jobs";
import { db } from "@/lib/db";
import { generateCatalogReport } from "@/lib/catalog-report";

export const runtime = "nodejs";

const validSorts = new Set(["name", "category", "price"]);

function options(request: NextRequest) {
  const category = request.nextUrl.searchParams.get("category")?.trim() || null;
  const includeOutOfStock = request.nextUrl.searchParams.get("includeOutOfStock") === "true";
  const sort = request.nextUrl.searchParams.get("sort") || "name";
  if (category && category.length > 80) throw new AppError("Categoría inválida.", 422);
  if (!validSorts.has(sort)) throw new AppError("Orden inválido.", 422);
  return { category, includeOutOfStock, sort: sort as "name" | "category" | "price" };
}

async function handleGET(request: NextRequest) {
  try {
    const session = await requireSession();
    const report = await generateCatalogReport(session.businessId, options(request));
    return new NextResponse(new Uint8Array(report.pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Length": String(report.pdf.byteLength),
        "Content-Disposition": `attachment; filename="${report.filename}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) { return apiError(error); }
}

async function handlePOST(request: NextRequest) {
  try {
    const session = await requireSession();
    const reportOptions = options(request);
    const job = await enqueueJob(db, {
      type: "GENERATE_CATALOG_PDF",
      businessId: session.businessId,
      payload: { ...reportOptions, requestedByUserId: session.userId },
      maxAttempts: 3,
    });
    return NextResponse.json({ jobId: job.id, status: job.status }, { status: 202 });
  } catch (error) { return apiError(error); }
}

export const GET = withAuthorization("/api/catalog/pdf", "GET", handleGET);
export const POST = withAuthorization("/api/catalog/pdf", "POST", handlePOST);
