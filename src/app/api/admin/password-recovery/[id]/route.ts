import { NextResponse } from "next/server";
import { z } from "zod";
import { requirePlatformAdmin } from "@/lib/platform-auth";
import { writePlatformAudit } from "@/lib/platform-audit";
import { db } from "@/lib/db";
import { apiError, AppError } from "@/lib/errors";
import { createRecoveryCode, encryptRecoveryCode, recoveryCodeHash, recoveryExpiry } from "@/lib/password-reset";
import { serializeRecoveryRequest } from "@/lib/recovery-requests";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };
const actionSchema = z.object({ action: z.enum(["CANCEL", "REGENERATE"]) });
const include = {
  business: { select: { id: true, name: true, phone: true } },
  user: { select: { id: true, name: true, email: true, phone: true } },
} as const;

export async function GET(_: Request, context: Context) {
  try {
    await requirePlatformAdmin();
    const { id } = await context.params;
    const recovery = await db.passwordResetRequest.findFirst({ where: { id, userId: { not: null } }, include });
    if (!recovery) throw new AppError("Solicitud de recuperación no encontrada.", 404, "NOT_FOUND");
    return NextResponse.json(serializeRecoveryRequest(recovery));
  } catch (error) {
    return apiError(error);
  }
}

export async function PATCH(request: Request, context: Context) {
  try {
    const admin = await requirePlatformAdmin();
    const { id } = await context.params;
    const input = actionSchema.parse(await request.json());
    const existing = await db.passwordResetRequest.findFirst({
      where: { id, userId: { not: null } },
      include: { user: { include: { business: { select: { active: true } } } } },
    });
    if (!existing?.user) throw new AppError("Solicitud de recuperación no encontrada.", 404, "NOT_FOUND");
    const recoveryUser = existing.user;

    if (input.action === "CANCEL") {
      if (existing.status === "USED") throw new AppError("Una solicitud utilizada no se puede cancelar.", 422, "RECOVERY_ALREADY_USED");
      await db.$transaction(async (tx) => {
        await tx.passwordResetRequest.update({
          where: { id },
          data: { status: "CANCELLED", cancelledAt: new Date(), codeHash: null, codeCiphertext: null, lockedUntil: null },
        });
        await writePlatformAudit(tx, {
          platformAdminId: admin.adminId,
          businessId: existing.businessId,
          action: "CANCEL",
          entity: "PASSWORD_RECOVERY",
          entityId: id,
          summary: `Canceló la solicitud de recuperación de ${recoveryUser.name}`,
        });
      });
    } else {
      if (!recoveryUser.active || !recoveryUser.business.active) throw new AppError("La cuenta asociada no está activa.", 422, "INACTIVE_ACCOUNT");
      if (existing.status === "USED") throw new AppError("Una solicitud utilizada no puede generar otro código.", 422, "RECOVERY_ALREADY_USED");
      const code = createRecoveryCode();
      const now = new Date();
      await db.$transaction(async (tx) => {
        await tx.passwordResetRequest.updateMany({
          where: { userId: existing.userId!, id: { not: id }, status: { in: ["PENDING", "CODE_GENERATED"] } },
          data: { status: "CANCELLED", cancelledAt: now, codeHash: null, codeCiphertext: null, lockedUntil: null },
        });
        await tx.passwordResetRequest.update({
          where: { id },
          data: {
            status: "CODE_GENERATED",
            codeHash: recoveryCodeHash(code),
            codeCiphertext: encryptRecoveryCode(code),
            generatedAt: now,
            expiresAt: recoveryExpiry(),
            usedAt: null,
            cancelledAt: null,
            failedAttempts: 0,
            lockedUntil: null,
            lastAttemptAt: null,
          },
        });
        await writePlatformAudit(tx, {
          platformAdminId: admin.adminId,
          businessId: existing.businessId,
          action: "REGENERATE_CODE",
          entity: "PASSWORD_RECOVERY",
          entityId: id,
          summary: `Generó un nuevo código de recuperación para ${recoveryUser.name}`,
        });
      });
    }

    const updated = await db.passwordResetRequest.findUniqueOrThrow({ where: { id }, include });
    return NextResponse.json(serializeRecoveryRequest(updated));
  } catch (error) {
    return apiError(error);
  }
}
