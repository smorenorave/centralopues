import { SignJWT, jwtVerify } from "jose";

export const PLATFORM_SESSION_COOKIE = "centro_ops_platform_session";
const PLATFORM_SESSION_DURATION = 60 * 60 * 8;
const ISSUER = "centro-operaciones";
const AUDIENCE = "platform-administration";

export type PlatformSession = {
  adminId: string;
  name: string;
  role: string;
};

function secret() {
  const value = process.env.AUTH_SECRET;
  if (!value || value.length < 32) throw new Error("AUTH_SECRET debe tener al menos 32 caracteres");
  return new TextEncoder().encode(value);
}

export async function createPlatformSessionToken(session: PlatformSession) {
  return new SignJWT(session)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${PLATFORM_SESSION_DURATION}s`)
    .setJti(crypto.randomUUID())
    .sign(secret());
}

export async function readPlatformSessionToken(token?: string): Promise<PlatformSession | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"], issuer: ISSUER, audience: AUDIENCE });
    if (!payload.adminId || !payload.name || !payload.role) return null;
    return { adminId: String(payload.adminId), name: String(payload.name), role: String(payload.role) };
  } catch {
    return null;
  }
}

export const platformSessionCookieOptions = {
  httpOnly: true,
  sameSite: "strict" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: PLATFORM_SESSION_DURATION,
};
