import { requireSession } from "./auth";
import { apiError, AppError } from "./errors";
import { can, canVisit, homePath, routePermissions } from "./access-policy";
import { db } from "./db";
import { writeAudit } from "./audit";
import { redirect } from "next/navigation";
import type { Session } from "./session-token";
import { requestAccess } from "./request-access-context";
import { checkOrigin } from "./request-origin";
export { checkOrigin } from "./request-origin";

export function assertPermission(session:Session,permission:string) {
  if(permission==="ADMIN" ? session.role!=="ADMIN" : !can(session,permission)) throw new AppError("No tienes permiso para realizar esta operación.",403,"FORBIDDEN");
}
export function withAuthorization<Args extends unknown[]>(path:string,method:string,handler:(...args:Args)=>Promise<Response>) {
  return async (...args:Args):Promise<Response> => {
    let session:Session|undefined;
    try {
      const request=args[0]; if(request instanceof Request) checkOrigin(request);
      session=await requireSession();
      if(session.role!=="ADMIN" && session.appointmentScope==="OWN" && path.startsWith("/api/jobs")) throw new AppError("Operación no autorizada.",403,"FORBIDDEN");
      const permissions=routePermissions(path,method);
      if(!permissions) throw new AppError("Operación no autorizada.",403,"FORBIDDEN");
      if(request instanceof Request && path==="/api/sales/[id]" && method==="PATCH") {
        const body=await request.clone().json();
        if(body.action==="VOID") {permissions.splice(0,permissions.length,"ADMIN","sales.read","sales.delete");}
      }
      permissions.forEach(p=>assertPermission(session!,p));
      const response=await requestAccess.run({userId:session.userId,businessId:session.businessId,sessionId:session.sessionId!,permissions,write:!["GET","HEAD","OPTIONS"].includes(method)},()=>handler(...args));
      if(response.status===403) await writeAudit(db,{businessId:session.businessId,userId:session.userId,action:"ACCESS_DENIED",entity:"ACCESS",entityId:path,summary:`${method} ${path}`});
      response.headers.set("Cache-Control","no-store, private");
      return response;
    } catch(error) {
      if(session && error instanceof AppError && error.status===403) await writeAudit(db,{businessId:session.businessId,userId:session.userId,action:"ACCESS_DENIED",entity:"ACCESS",entityId:path,summary:`${method} ${path}`});
      return apiError(error);
    }
  };
}
export async function requirePageAccess(path:string) {
  const session=await requireSession().catch(()=>null);
  if(!session) redirect("/login");
  if(!canVisit(session,path)) redirect(homePath(session));
  return session;
}
