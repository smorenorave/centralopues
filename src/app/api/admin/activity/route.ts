import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { apiError } from "@/lib/errors";
import { requirePlatformAdmin } from "@/lib/platform-auth";

export async function GET(request: NextRequest) {
  try {
    await requirePlatformAdmin();
    const businessId = request.nextUrl.searchParams.get("businessId") || undefined;
    const logs = await db.platformAdminAuditLog.findMany({ where: { businessId }, include: { platformAdmin: { select: { name: true, email: true } }, business: { select: { id: true, name: true } } }, orderBy: { createdAt: "desc" }, take: 300 });
    return NextResponse.json(logs);
  } catch (error) {
    return apiError(error);
  }
}
