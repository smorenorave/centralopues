import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { apiError } from "@/lib/errors";
import { assertImportType, csvTemplate, importTypeLabel } from "@/lib/csv-import";

export async function GET(request: NextRequest) {
  try {
    await requireSession();
    const type = assertImportType(request.nextUrl.searchParams.get("type") ?? "");
    return new NextResponse(csvTemplate(type), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="formato-${importTypeLabel(type).toLowerCase()}.csv"`, "cache-control": "no-store" } });
  } catch (error) { return apiError(error); }
}
