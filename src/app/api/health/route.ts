import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const startedAt = Date.now();
  try {
    await db.$queryRaw`SELECT 1`;
    const [ready, scheduled, failed] = await Promise.all([
      db.backgroundJob.count({ where: { status: { in: ["PENDING", "RETRY", "RUNNING"] }, runAt: { lte: new Date() } } }),
      db.backgroundJob.count({ where: { status: { in: ["PENDING", "RETRY"] }, runAt: { gt: new Date() } } }),
      db.backgroundJob.count({ where: { status: "FAILED", failedAt: { gte: new Date(Date.now() - 24 * 60 * 60_000) } } }),
    ]);
    return NextResponse.json({ status: "ok", database: "ok", queue: { ready, scheduled, failedLast24Hours: failed }, responseMs: Date.now() - startedAt }, { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ status: "unavailable", database: "unavailable", responseMs: Date.now() - startedAt }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}
