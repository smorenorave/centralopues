import { cookies } from "next/headers";
import { AppError } from "./errors";
import { db } from "./db";
import { readSessionToken, SESSION_COOKIE } from "./session-token";

export { createSessionToken, SESSION_COOKIE, sessionCookieOptions } from "./session-token";

export async function requireSession() {
  const cookieStore = await cookies();
  const session = await readSessionToken(cookieStore.get(SESSION_COOKIE)?.value);
  if (!session) throw new AppError("Tu sesión expiró. Inicia sesión de nuevo.", 401, "UNAUTHORIZED");
  const user = await db.user.findFirst({
    where: { id: session.userId, businessId: session.businessId, active: true, business: { active: true, deletedAt: null } },
    select: { id: true, businessId: true, name: true, role: true },
  });
  if (!user) throw new AppError("Tu sesión ya no está activa.", 401, "UNAUTHORIZED");
  return { userId: user.id, businessId: user.businessId, name: user.name, role: user.role };
}
