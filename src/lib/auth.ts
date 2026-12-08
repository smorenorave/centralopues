import { cookies } from "next/headers";
import { AppError } from "./errors";
import { db } from "./db";
import { readSessionToken, SESSION_COOKIE } from "./session-token";
import { createSessionToken as signToken, type Session } from "./session-token";
import { effectivePermissions } from "./access-policy";

export { SESSION_COOKIE, sessionCookieOptions } from "./session-token";

export async function createSessionToken(session: Session, expectedPasswordHash?:string) {
  const sessionId = crypto.randomUUID();
  await db.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM Business WHERE id = ${session.businessId} FOR UPDATE`;
    const user=await tx.user.findFirst({where:{id:session.userId,businessId:session.businessId,active:true,business:{active:true,deletedAt:null}}});
    if(!user||(expectedPasswordHash&&user.passwordHash!==expectedPasswordHash)) throw new AppError("Las credenciales cambiaron. Inicia sesión de nuevo.",401,"UNAUTHORIZED");
    await tx.userSession.create({data:{id:sessionId,userId:session.userId,businessId:session.businessId,expiresAt:new Date(Date.now()+10*60*60*1000)}});
  });
  return signToken({...session,sessionId});
}

export async function requireSession() {
  const cookieStore = await cookies();
  const session = await readSessionToken(cookieStore.get(SESSION_COOKIE)?.value);
  if (!session?.sessionId) throw new AppError("Tu sesión expiró. Inicia sesión de nuevo.", 401, "UNAUTHORIZED");
  const stored = await db.userSession.findFirst({where:{id:session.sessionId,userId:session.userId,businessId:session.businessId,revokedAt:null,expiresAt:{gt:new Date()},lastSeenAt:{gt:new Date(Date.now()-60*60*1000)}}});
  if(!stored) throw new AppError("Tu sesión fue cerrada o expiró.",401,"UNAUTHORIZED");
  const user = await db.user.findFirst({
    where: { id: session.userId, businessId: session.businessId, active: true, business: { active: true, deletedAt: null } },
    select: { id: true, businessId: true, name: true, role: true, allowedServiceIds:true,accessOverrides:true, appointmentScope:true, accessRoles:{include:{role:true}} },
  });
  if (!user) throw new AppError("Tu sesión ya no está activa.", 401, "UNAUTHORIZED");
  if(Date.now()-stored.lastSeenAt.getTime()>60_000) await db.userSession.updateMany({where:{id:stored.id,revokedAt:null},data:{lastSeenAt:new Date()}});
  const permissions=effectivePermissions(user.accessRoles.map(r=>JSON.parse(r.role.permissionsJson)),JSON.parse(user.accessOverrides??"{}"));
  return { userId: user.id, businessId: user.businessId, name: user.name, role: user.role, sessionId:stored.id, permissions, allowedServiceIds:user.allowedServiceIds?JSON.parse(user.allowedServiceIds):null, appointmentScope:user.appointmentScope };
}
