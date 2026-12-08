import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE = "centro_ops_session";
const SESSION_DURATION = 60 * 60 * 10;

export type Session = {
  sessionId?: string;
  permissions?: string[];
  allowedServiceIds?:string[]|null;
  appointmentScope?: string;
  userId: string;
  businessId: string;
  name: string;
  role: string;
};

function secret() {
  const value = process.env.AUTH_SECRET;
  if (!value || value.length < 32) throw new Error("AUTH_SECRET debe tener al menos 32 caracteres");
  return new TextEncoder().encode(value);
}

export async function createSessionToken(session: Session) {
  return new SignJWT(session)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DURATION}s`)
    .setJti(session.sessionId ?? crypto.randomUUID())
    .sign(secret());
}

export async function readSessionToken(token?: string): Promise<Session | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"] });
    if (!payload.userId || !payload.businessId || !payload.name || !payload.role) return null;
    return { userId: String(payload.userId), businessId: String(payload.businessId), name: String(payload.name), role: String(payload.role), sessionId: typeof payload.sessionId === "string" ? payload.sessionId : undefined };
  } catch {
    return null;
  }
}

export const sessionCookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: SESSION_DURATION,
};
