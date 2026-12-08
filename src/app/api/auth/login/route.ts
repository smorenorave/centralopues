import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { apiError, AppError } from "@/lib/errors";
import { createSessionToken, SESSION_COOKIE, sessionCookieOptions } from "@/lib/auth";
import { loginSchema } from "@/lib/validators";
import { consumeLoginAttempt } from "@/lib/login-rate-limit";
import { checkOrigin } from "@/lib/authorization";
import { writeAudit } from "@/lib/audit";

export async function POST(request: Request) {
  try {
    checkOrigin(request);
    const input = loginSchema.parse(await request.json());
    const rateKey=await consumeLoginAttempt(input.email);
    const user = await db.user.findUnique({ where: { email: input.email }, include: { business: true } });
    const canAccess = user?.active && user.business.active && !user.business.deletedAt;
    const valid = canAccess ? await bcrypt.compare(input.password, user.passwordHash) : false;
    if (!user || !canAccess || !valid) {
      if(user) await writeAudit(db,{businessId:user.businessId,userId:user.id,action:"LOGIN_FAILED",entity:"ACCESS",entityId:user.id,summary:"Intento fallido de inicio de sesión"});
      await new Promise((resolve) => setTimeout(resolve, 350));
      throw new AppError("Correo o contraseña incorrectos.", 401, "INVALID_CREDENTIALS");
    }
    const token = await createSessionToken({ userId: user.id, businessId: user.businessId, name: user.name, role: user.role },user.passwordHash);
    await db.loginRateLimit.deleteMany({where:{id:rateKey}});
    await writeAudit(db,{businessId:user.businessId,userId:user.id,action:"LOGIN",entity:"ACCESS",entityId:user.id,summary:"Inició sesión"});
    const response = NextResponse.json({ user: { name: user.name, business: user.business.name } });
    response.cookies.set(SESSION_COOKIE, token, sessionCookieOptions);
    return response;
  } catch (error) {
    return apiError(error);
  }
}
