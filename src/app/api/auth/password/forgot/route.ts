import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { apiError } from "@/lib/errors";
import {
  createRecoveryCode,
  encryptRecoveryCode,
  normalizeIdentifier,
  recoveryCodeHash,
  recoveryExpiry,
  recoveryWindowStart,
  RECOVERY_IDENTIFIER_LIMIT,
  RECOVERY_IP_LIMIT,
  requestIp,
  secureLookupHash,
} from "@/lib/password-reset";
import { recoveryRequestSchema } from "@/lib/validators";

export const runtime = "nodejs";
const genericMessage = "Tu solicitud de recuperación fue enviada al administrador. Solicita tu código de recuperación para continuar.";

export async function POST(request: Request) {
  const startedAt = Date.now();
  try {
    const input = recoveryRequestSchema.parse(await request.json());
    const normalizedIdentifier = normalizeIdentifier(input.identifier);
    const identifierHash = secureLookupHash(normalizedIdentifier);
    const ipHash = secureLookupHash(requestIp(request));
    const since = recoveryWindowStart();
    const [identifierAttempts, ipAttempts] = await Promise.all([
      db.passwordResetRequest.count({ where: { identifierHash, createdAt: { gte: since } } }),
      db.passwordResetRequest.count({ where: { ipHash, createdAt: { gte: since } } }),
    ]);
    if (identifierAttempts < RECOVERY_IDENTIFIER_LIMIT && ipAttempts < RECOVERY_IP_LIMIT) {
      let user = null;
      if (normalizedIdentifier.includes("@")) {
        user = await db.user.findUnique({
          where: { email: normalizedIdentifier },
          include: { business: { select: { active: true } } },
        });
      } else {
        const candidates = await db.user.findMany({
          where: { active: true, phone: { not: null }, business: { active: true } },
          include: { business: { select: { active: true } } },
        });
        const matches = candidates.filter((candidate) => normalizeIdentifier(candidate.phone ?? "") === normalizedIdentifier);
        user = matches.length === 1 ? matches[0] : null;
      }

      if (user?.active && user.business.active) {
        const code = createRecoveryCode();
        await db.$transaction(async (tx) => {
          await tx.passwordResetRequest.updateMany({
            where: { userId: user.id, status: { in: ["PENDING", "CODE_GENERATED"] } },
            data: { status: "CANCELLED", cancelledAt: new Date(), codeHash: null, codeCiphertext: null },
          });
          await tx.passwordResetRequest.create({
            data: {
              businessId: user.businessId,
              userId: user.id,
              identifierHash,
              ipHash,
              codeHash: recoveryCodeHash(code),
              codeCiphertext: encryptRecoveryCode(code),
              status: "CODE_GENERATED",
              generatedAt: new Date(),
              expiresAt: recoveryExpiry(),
            },
          });
        });
      } else {
        await db.passwordResetRequest.create({ data: { identifierHash, ipHash, status: "PENDING" } });
      }
    }
    const remaining = 400 - (Date.now() - startedAt); if (remaining > 0) await new Promise((resolve) => setTimeout(resolve, remaining));
    return NextResponse.json({ message: genericMessage });
  } catch (error) { return apiError(error); }
}
