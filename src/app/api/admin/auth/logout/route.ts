import { NextResponse } from "next/server";
import { apiError } from "@/lib/errors";
import { PLATFORM_SESSION_COOKIE, platformSessionCookieOptions, requirePlatformAdmin } from "@/lib/platform-auth";
import { db } from "@/lib/db";
import { writePlatformAudit } from "@/lib/platform-audit";

export async function POST() {
  try {
    const admin = await requirePlatformAdmin();
    await writePlatformAudit(db, { platformAdminId: admin.adminId, action: "LOGOUT", entity: "PLATFORM_SESSION", entityId: admin.adminId, summary: "Cerró la sesión del panel principal" });
    const response = NextResponse.json({ ok: true });
    response.cookies.set(PLATFORM_SESSION_COOKIE, "", { ...platformSessionCookieOptions, maxAge: 0 });
    return response;
  } catch (error) {
    const response = await apiError(error);
    response.cookies.set(PLATFORM_SESSION_COOKIE, "", { ...platformSessionCookieOptions, maxAge: 0 });
    return response;
  }
}
