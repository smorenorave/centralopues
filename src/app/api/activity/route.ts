import { withAuthorization } from "@/lib/authorization";
import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { apiError } from "@/lib/errors";

async function handleGET(request: NextRequest) {
  try {
    const session = await requireSession(); const entity = request.nextUrl.searchParams.get("entity") ?? undefined;
    const logs = await db.auditLog.findMany({ where: { businessId: session.businessId, ...(entity ? { entity } : {}) }, include: { user: { select: { name: true } } }, orderBy: { createdAt: "desc" }, take: 300 });
    return NextResponse.json(logs.map(({ dataJson, ...log }) => {
      let data: unknown = null;
      if (dataJson) { try { data = JSON.parse(dataJson); } catch { data = null; } }
      return { ...log, data };
    }));
  } catch (error) { return apiError(error); }
}

export const GET = withAuthorization("/api/activity", "GET", handleGET);
