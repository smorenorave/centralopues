import { withAuthorization } from "@/lib/authorization";
import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { apiError } from "@/lib/errors";

async function handleGET() {
  try {
    const session = await requireSession();
    const business = await db.business.findUniqueOrThrow({ where: { id: session.businessId }, select: { name: true, currency: true, timezone: true } });
    return NextResponse.json({userId:session.userId,businessId:session.businessId,name:session.name,role:session.role,permissions:session.permissions,appointmentScope:session.appointmentScope,business});
  } catch (error) {
    return apiError(error);
  }
}

export const GET = withAuthorization("/api/me", "GET", handleGET);
