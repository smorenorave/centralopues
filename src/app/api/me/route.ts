import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { apiError } from "@/lib/errors";

export async function GET() {
  try {
    const session = await requireSession();
    const business = await db.business.findUniqueOrThrow({ where: { id: session.businessId }, select: { name: true, currency: true, timezone: true } });
    return NextResponse.json({ ...session, business });
  } catch (error) {
    return apiError(error);
  }
}
