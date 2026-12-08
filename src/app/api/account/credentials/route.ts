import { withAuthorization } from "@/lib/authorization";
import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { apiError, AppError } from "@/lib/errors";
import { credentialsSchema } from "@/lib/validators";

async function handleGET() {
  try {
    const session = await requireSession();
    const user = await db.user.findFirst({ where: { id: session.userId, businessId: session.businessId, active: true }, select: { email: true } });
    if (!user) throw new AppError("Usuario no encontrado.", 404, "NOT_FOUND");
    return NextResponse.json(user);
  } catch (error) { return apiError(error); }
}

async function handlePATCH(request: Request) {
  try {
    const session = await requireSession();
    const input = credentialsSchema.parse(await request.json());
    const user = await db.user.findFirst({ where: { id: session.userId, businessId: session.businessId, active: true } });
    if (!user || !(await bcrypt.compare(input.currentPassword, user.passwordHash))) throw new AppError("La contraseña actual no es correcta.", 422, "INVALID_PASSWORD");
    const duplicate = await db.user.findFirst({ where: { email: input.email, id: { not: user.id } }, select: { id: true } });
    if (duplicate) throw new AppError("Ese correo ya está asociado a otra cuenta.", 409, "DUPLICATE_EMAIL");
    const passwordHash = input.newPassword ? await bcrypt.hash(input.newPassword, 12) : undefined;
    const updated = await db.$transaction(async (tx) => {
      await tx.userSession.updateMany({where:{userId:user.id,businessId:session.businessId,revokedAt:null},data:{revokedAt:new Date()}});
      const result = await tx.user.update({ where: { id: user.id }, data: { email: input.email, passwordHash }, select: { email: true } });
      await writeAudit(tx, { businessId: session.businessId, userId: session.userId, action: "UPDATE_CREDENTIALS", entity: "USER", entityId: user.id, summary: "Actualizó sus credenciales de acceso", data: { previousEmail: user.email, email: input.email, passwordChanged: !!passwordHash } });
      return result;
    });
    return NextResponse.json(updated);
  } catch (error) { return apiError(error); }
}

export const GET = withAuthorization("/api/account/credentials", "GET", handleGET);
export const PATCH = withAuthorization("/api/account/credentials", "PATCH", handlePATCH);
