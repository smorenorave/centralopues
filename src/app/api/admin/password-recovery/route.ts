import { NextResponse } from "next/server";
import { requirePlatformAdmin } from "@/lib/platform-auth";
import { db } from "@/lib/db";
import { apiError } from "@/lib/errors";
import { serializeRecoveryRequest } from "@/lib/recovery-requests";

export const runtime = "nodejs";

const include = {
  business: { select: { id: true, name: true, phone: true } },
  user: { select: { id: true, name: true, email: true, phone: true } },
} as const;

export async function GET() {
  try {
    await requirePlatformAdmin();
    const now = new Date();
    await db.passwordResetRequest.updateMany({
      where: { status: "CODE_GENERATED", expiresAt: { lte: now } },
      data: { status: "EXPIRED", codeHash: null, codeCiphertext: null },
    });
    const requests = await db.passwordResetRequest.findMany({
      where: { userId: { not: null } },
      include,
      orderBy: { createdAt: "desc" },
      take: 250,
    });
    return NextResponse.json(requests.map(serializeRecoveryRequest));
  } catch (error) {
    return apiError(error);
  }
}
