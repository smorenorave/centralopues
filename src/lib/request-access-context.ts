import { AsyncLocalStorage } from "node:async_hooks";
import type { Prisma } from "@/generated/prisma-client";
import { AppError } from "./app-error";
import { can, effectivePermissions } from "./access-policy";
type Context={userId:string;businessId:string;sessionId:string;permissions:string[];write:boolean};
export const requestAccess = new AsyncLocalStorage<Context>();

// All request-owned write transactions serialize with permission changes on the
// business row. A revocation that commits first prevents the pending write.
export async function validateTransactionAccess(tx:Prisma.TransactionClient,context:Context) {
 await tx.$queryRaw`SELECT id FROM Business WHERE id = ${context.businessId} FOR UPDATE`;
 const [user,session]=await Promise.all([
  tx.user.findFirst({where:{id:context.userId,businessId:context.businessId,active:true,business:{active:true,deletedAt:null}},include:{accessRoles:{include:{role:true}}}}),
  tx.userSession.findFirst({where:{id:context.sessionId,userId:context.userId,businessId:context.businessId,revokedAt:null,expiresAt:{gt:new Date()},lastSeenAt:{gt:new Date(Date.now()-3600000)}}}),
 ]);
 if(!user||!session) throw new AppError("La sesión fue revocada.",401,"UNAUTHORIZED");
 const access={role:user.role,appointmentScope:user.appointmentScope,permissions:effectivePermissions(user.accessRoles.map(r=>JSON.parse(r.role.permissionsJson)),JSON.parse(user.accessOverrides??"{}"))};
 if(context.permissions.some(p=>p==="ADMIN"?user.role!=="ADMIN":!can(access,p))) throw new AppError("El permiso fue revocado.",403,"FORBIDDEN");
}
