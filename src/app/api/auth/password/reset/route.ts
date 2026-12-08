import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { apiError, AppError } from "@/lib/errors";
import { INVALID_RECOVERY_CODE_MESSAGE, readRecoveryChallenge } from "@/lib/password-reset";
import { resetPasswordSchema } from "@/lib/validators";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const input = resetPasswordSchema.parse(await request.json());
    const challenge = await readRecoveryChallenge(input.verificationToken);
    if (!challenge) throw new AppError(INVALID_RECOVERY_CODE_MESSAGE, 422, "INVALID_RECOVERY_CODE");
    const reset = await db.passwordResetRequest.findFirst({
      where: { id: challenge.requestId, userId: challenge.userId },
      include: { user: { include: { business: { select: { active: true } } } } },
    });
    if (!reset?.user || reset.status !== "CODE_GENERATED" || reset.usedAt || !reset.expiresAt || reset.expiresAt <= new Date() || !reset.user.active || !reset.user.business.active) throw new AppError(INVALID_RECOVERY_CODE_MESSAGE, 422, "INVALID_RECOVERY_CODE");
    const passwordHash = await bcrypt.hash(input.password, 12);
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM Business WHERE id = ${reset.businessId!} FOR UPDATE`;
      const usedAt = new Date();
      const claimed = await tx.passwordResetRequest.updateMany({ where: { id: reset.id, userId: challenge.userId, status: "CODE_GENERATED", usedAt: null, expiresAt: { gt: usedAt } }, data: { status: "USED", usedAt, codeHash: null, codeCiphertext: null, lockedUntil: null } });
      if (claimed.count !== 1) throw new AppError(INVALID_RECOVERY_CODE_MESSAGE, 422, "INVALID_RECOVERY_CODE");
      await tx.user.update({ where: { id: reset.userId! }, data: { passwordHash } });
      await tx.userSession.updateMany({where:{userId:reset.userId!,revokedAt:null},data:{revokedAt:new Date()}});
      await tx.passwordResetRequest.updateMany({ where: { userId: reset.userId, id: { not: reset.id }, status: { in: ["PENDING", "CODE_GENERATED"] } }, data: { status: "CANCELLED", cancelledAt: usedAt, codeHash: null, codeCiphertext: null } });
      await writeAudit(tx, { businessId: reset.businessId!, userId: reset.userId!, action: "PASSWORD_RESET", entity: "USER", entityId: reset.userId!, summary: "Restableció su contraseña mediante código administrado" });
    });
    return NextResponse.json({ message: "Tu contraseña fue actualizada. Ya puedes iniciar sesión." });
  } catch (error) { return apiError(error); }
}
