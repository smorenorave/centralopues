import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { apiError, AppError } from "@/lib/errors";
import { requirePlatformAdmin } from "@/lib/platform-auth";
import { writePlatformAudit } from "@/lib/platform-audit";
import { adminUserUpdateSchema } from "@/lib/validators";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string; userId: string }> }) {
  try {
    const admin = await requirePlatformAdmin();
    const { id: businessId, userId } = await params;
    const input = adminUserUpdateSchema.parse(await request.json());
    const user = await db.user.findFirst({ where: { id: userId, businessId }, include: { business: { select: { name: true } } } });
    if (!user) throw new AppError("Usuario no encontrado dentro de este negocio.", 404, "USER_NOT_FOUND");
    if (user.active && user.role === "ADMIN" && (!input.active || input.role !== "ADMIN")) {
      const otherAdmins = await db.user.count({ where: { businessId, active: true, role: "ADMIN", id: { not: userId } } });
      if (!otherAdmins) throw new AppError("El negocio debe conservar al menos un administrador activo.", 409, "LAST_BUSINESS_ADMIN");
    }
    const passwordHash = input.temporaryPassword ? await bcrypt.hash(input.temporaryPassword, 12) : undefined;
    const updated = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM Business WHERE id = ${businessId} FOR UPDATE`;
      const target=await tx.user.findFirstOrThrow({where:{id:userId,businessId}});
      if(target.active&&target.role==="ADMIN"&&(!input.active||input.role!=="ADMIN")&&await tx.user.count({where:{businessId,active:true,role:"ADMIN",id:{not:userId}}})===0) throw new AppError("El negocio debe conservar al menos un administrador activo.",409);
      await tx.userSession.updateMany({where:{userId,businessId,revokedAt:null},data:{revokedAt:new Date()}});
      const result = await tx.user.update({ where: { id: userId }, data: { name: input.name, email: input.email, phone: input.phone, role: input.role, active: input.active, ...(passwordHash ? { passwordHash } : {}) }, select: { id: true, name: true, email: true, phone: true, role: true, active: true, createdAt: true, updatedAt: true } });
      await writePlatformAudit(tx, {
        platformAdminId: admin.adminId, businessId, action: input.temporaryPassword ? "RESET_PASSWORD" : "UPDATE", entity: "BUSINESS_USER", entityId: userId,
        summary: `${input.temporaryPassword ? "Restableció la contraseña y actualizó" : "Actualizó"} al usuario ${result.email} de ${user.business.name}`,
        data: { before: { name: user.name, email: user.email, phone: user.phone, role: user.role, active: user.active }, after: { name: result.name, email: result.email, phone: result.phone, role: result.role, active: result.active }, passwordReset: Boolean(input.temporaryPassword) },
      });
      return result;
    });
    return NextResponse.json(updated);
  } catch (error) {
    return apiError(error);
  }
}
