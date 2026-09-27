import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { apiError } from "@/lib/errors";
import { requirePlatformAdmin } from "@/lib/platform-auth";

export async function GET() {
  try {
    await requirePlatformAdmin();
    const now = new Date();
    const nextMonth = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    const [businesses, active, suspended, expiring, unresolvedErrors, activeSupport, recentBusinesses, recentActivity] = await Promise.all([
      db.business.count(),
      db.business.count({ where: { status: "ACTIVE" } }),
      db.business.count({ where: { status: "SUSPENDED" } }),
      db.subscription.count({ where: { endsAt: { gte: now, lte: nextMonth }, status: { in: ["TRIAL", "ACTIVE"] } } }),
      db.systemEvent.count({ where: { resolvedAt: null, level: { in: ["ERROR", "CRITICAL"] } } }),
      db.supportSession.count({ where: { status: "ACTIVE", expiresAt: { gt: now } } }),
      db.business.findMany({ select: { id: true, name: true, status: true, createdAt: true, subscription: { select: { status: true, plan: { select: { name: true, code: true } } } } }, orderBy: { createdAt: "desc" }, take: 6 }),
      db.platformAdminAuditLog.findMany({ include: { platformAdmin: { select: { name: true } }, business: { select: { name: true } } }, orderBy: { createdAt: "desc" }, take: 8 }),
    ]);
    return NextResponse.json({ metrics: { businesses, active, suspended, expiring, unresolvedErrors, activeSupport }, recentBusinesses, recentActivity });
  } catch (error) {
    return apiError(error);
  }
}
