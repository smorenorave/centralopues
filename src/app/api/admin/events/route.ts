import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { apiError } from "@/lib/errors";
import { requirePlatformAdmin } from "@/lib/platform-auth";

export async function GET(request: NextRequest) {
  try {
    await requirePlatformAdmin();
    const businessId = request.nextUrl.searchParams.get("businessId") || undefined;
    const unresolvedOnly = request.nextUrl.searchParams.get("unresolved") !== "false";
    const events = await db.systemEvent.findMany({ where: { businessId, ...(unresolvedOnly ? { resolvedAt: null } : {}) }, include: { business: { select: { id: true, name: true } }, resolvedBy: { select: { name: true } } }, orderBy: { createdAt: "desc" }, take: 300 });
    return NextResponse.json(events);
  } catch (error) {
    return apiError(error);
  }
}
