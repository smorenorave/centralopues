import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { apiError, AppError } from "@/lib/errors";
import {
  createRecoveryChallenge,
  INVALID_RECOVERY_CODE_MESSAGE,
  normalizeIdentifier,
  recoveryCodeMatches,
  recoveryLockExpiry,
  RECOVERY_MAX_FAILED_ATTEMPTS,
  secureLookupHash,
} from "@/lib/password-reset";
import { recoveryCodeSchema } from "@/lib/validators";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const input = recoveryCodeSchema.parse(await request.json());
    const now = new Date();
    const identifierHash = secureLookupHash(normalizeIdentifier(input.identifier));
    const recovery = await db.passwordResetRequest.findFirst({
      where: { identifierHash, userId: { not: null } },
      orderBy: { createdAt: "desc" },
    });

    if (!recovery || recovery.status !== "CODE_GENERATED" || !recovery.userId || !recovery.codeHash) {
      throw new AppError(INVALID_RECOVERY_CODE_MESSAGE, 422, "INVALID_RECOVERY_CODE");
    }
    if (!recovery.expiresAt || recovery.expiresAt <= now) {
      await db.passwordResetRequest.updateMany({
        where: { id: recovery.id, status: "CODE_GENERATED" },
        data: { status: "EXPIRED", codeHash: null, codeCiphertext: null },
      });
      throw new AppError(INVALID_RECOVERY_CODE_MESSAGE, 422, "INVALID_RECOVERY_CODE");
    }
    if (recovery.lockedUntil && recovery.lockedUntil > now) {
      throw new AppError(INVALID_RECOVERY_CODE_MESSAGE, 422, "INVALID_RECOVERY_CODE");
    }

    if (!recoveryCodeMatches(input.code, recovery.codeHash)) {
      const attempts = recovery.lockedUntil && recovery.lockedUntil <= now ? 1 : recovery.failedAttempts + 1;
      await db.passwordResetRequest.update({
        where: { id: recovery.id },
        data: {
          failedAttempts: attempts,
          lastAttemptAt: now,
          lockedUntil: attempts >= RECOVERY_MAX_FAILED_ATTEMPTS ? recoveryLockExpiry() : null,
        },
      });
      throw new AppError(INVALID_RECOVERY_CODE_MESSAGE, 422, "INVALID_RECOVERY_CODE");
    }

    const verificationToken = await createRecoveryChallenge({ requestId: recovery.id, userId: recovery.userId });
    await db.passwordResetRequest.update({
      where: { id: recovery.id },
      data: { failedAttempts: 0, lockedUntil: null, lastAttemptAt: now },
    });
    return NextResponse.json({ verificationToken });
  } catch (error) {
    return apiError(error);
  }
}
