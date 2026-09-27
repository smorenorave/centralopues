import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { apiError, AppError } from "@/lib/errors";
import { createPlatformSessionToken, PLATFORM_SESSION_COOKIE, platformSessionCookieOptions } from "@/lib/platform-auth";
import { writePlatformAudit } from "@/lib/platform-audit";
import { platformLoginSchema } from "@/lib/validators";

export async function POST(request: Request) {
  try {
    const input = platformLoginSchema.parse(await request.json());
    const admin = await db.platformAdmin.findUnique({ where: { email: input.email } });
    const valid = admin?.active ? await bcrypt.compare(input.password, admin.passwordHash) : false;
    if (!admin || !valid || admin.role !== "SUPER_ADMIN") {
      await new Promise((resolve) => setTimeout(resolve, 450));
      throw new AppError("Correo o contraseña incorrectos.", 401, "INVALID_PLATFORM_CREDENTIALS");
    }
    await db.$transaction(async (tx) => {
      await tx.platformAdmin.update({ where: { id: admin.id }, data: { lastLoginAt: new Date() } });
      await writePlatformAudit(tx, { platformAdminId: admin.id, action: "LOGIN", entity: "PLATFORM_SESSION", entityId: admin.id, summary: "Inició sesión en el panel principal" });
    });
    const token = await createPlatformSessionToken({ adminId: admin.id, name: admin.name, role: admin.role });
    const response = NextResponse.json({ admin: { name: admin.name, email: admin.email, role: admin.role } });
    response.cookies.set(PLATFORM_SESSION_COOKIE, token, platformSessionCookieOptions);
    return response;
  } catch (error) {
    return apiError(error);
  }
}
