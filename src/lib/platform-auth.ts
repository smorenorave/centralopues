import { cookies } from "next/headers";
import { AppError } from "./errors";
import { db } from "./db";
import { PLATFORM_SESSION_COOKIE, readPlatformSessionToken } from "./platform-session-token";

export { createPlatformSessionToken, PLATFORM_SESSION_COOKIE, platformSessionCookieOptions } from "./platform-session-token";

export async function requirePlatformAdmin() {
  const cookieStore = await cookies();
  const session = await readPlatformSessionToken(cookieStore.get(PLATFORM_SESSION_COOKIE)?.value);
  if (!session) throw new AppError("La sesión administrativa expiró.", 401, "PLATFORM_UNAUTHORIZED");
  const admin = await db.platformAdmin.findFirst({
    where: { id: session.adminId, active: true, role: "SUPER_ADMIN" },
    select: { id: true, name: true, email: true, role: true },
  });
  if (!admin) throw new AppError("Este acceso administrativo ya no está activo.", 401, "PLATFORM_UNAUTHORIZED");
  return { adminId: admin.id, name: admin.name, email: admin.email, role: admin.role };
}
