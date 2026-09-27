import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { jwtVerify, SignJWT } from "jose";

export const RECOVERY_CODE_TTL_MINUTES = 60;
export const RECOVERY_WINDOW_MINUTES = 15;
export const RECOVERY_IDENTIFIER_LIMIT = 3;
export const RECOVERY_IP_LIMIT = 10;
export const RECOVERY_MAX_FAILED_ATTEMPTS = 5;
export const RECOVERY_LOCK_MINUTES = 15;
export const RECOVERY_CHALLENGE_MINUTES = 10;
export const INVALID_RECOVERY_CODE_MESSAGE = "El código ingresado no es válido o ya no está disponible.";

const codeAlphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

function authSecret() {
  const value = process.env.AUTH_SECRET;
  if (!value || value.length < 32) throw new Error("AUTH_SECRET debe tener al menos 32 caracteres");
  return value;
}

function purposeKey(purpose: string) {
  return createHash("sha256").update(`${purpose}:${authSecret()}`).digest();
}

export function normalizeIdentifier(value: string) {
  const trimmed = value.trim();
  if (trimmed.includes("@")) return trimmed.toLowerCase();
  return trimmed.replace(/[^0-9]/g, "");
}

export function normalizeRecoveryCode(value: string) {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function secureLookupHash(value: string) {
  return createHmac("sha256", purposeKey("recovery-lookup")).update(value).digest("hex");
}

export function recoveryCodeHash(code: string) {
  return createHmac("sha256", purposeKey("recovery-code")).update(normalizeRecoveryCode(code)).digest("hex");
}

export function recoveryCodeMatches(code: string, expectedHash: string) {
  const actual = Buffer.from(recoveryCodeHash(code), "hex");
  const expected = Buffer.from(expectedHash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function createRecoveryCode() {
  const bytes = randomBytes(10);
  const raw = Array.from(bytes, (byte) => codeAlphabet[byte % codeAlphabet.length]).join("");
  return `${raw.slice(0, 5)}-${raw.slice(5)}`;
}

export function encryptRecoveryCode(code: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", purposeKey("recovery-encryption"), iv);
  const encrypted = Buffer.concat([cipher.update(code, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), encrypted].map((part) => part.toString("base64url")).join(".");
}

export function decryptRecoveryCode(value: string) {
  try {
    const [ivValue, tagValue, encryptedValue] = value.split(".");
    if (!ivValue || !tagValue || !encryptedValue) return null;
    const decipher = createDecipheriv("aes-256-gcm", purposeKey("recovery-encryption"), Buffer.from(ivValue, "base64url"));
    decipher.setAuthTag(Buffer.from(tagValue, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(encryptedValue, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

export function recoveryExpiry() {
  return new Date(Date.now() + RECOVERY_CODE_TTL_MINUTES * 60_000);
}

export function recoveryWindowStart() {
  return new Date(Date.now() - RECOVERY_WINDOW_MINUTES * 60_000);
}

export function recoveryLockExpiry() {
  return new Date(Date.now() + RECOVERY_LOCK_MINUTES * 60_000);
}

export function requestIp(request: Request) {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
    || request.headers.get("x-real-ip")?.trim()
    || "local";
}

type RecoveryChallenge = { requestId: string; userId: string };

export async function createRecoveryChallenge(value: RecoveryChallenge) {
  return new SignJWT({ requestId: value.requestId, userId: value.userId, purpose: "password-recovery" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${RECOVERY_CHALLENGE_MINUTES}m`)
    .setJti(crypto.randomUUID())
    .setIssuer("centro-operaciones")
    .setAudience("password-recovery")
    .sign(purposeKey("recovery-challenge"));
}

export async function readRecoveryChallenge(token: string): Promise<RecoveryChallenge | null> {
  try {
    const { payload } = await jwtVerify(token, purposeKey("recovery-challenge"), {
      algorithms: ["HS256"],
      issuer: "centro-operaciones",
      audience: "password-recovery",
    });
    if (payload.purpose !== "password-recovery" || !payload.requestId || !payload.userId) return null;
    return { requestId: String(payload.requestId), userId: String(payload.userId) };
  } catch {
    return null;
  }
}
