import type { Session } from "./session-token";
import { can } from "./access-policy";
import { AppError } from "./app-error";
import type { requestAccess } from "./request-access-context";
export type JobAccess=NonNullable<ReturnType<typeof requestAccess.getStore>>;
export function readJobAccess(payloadJson:string|null):JobAccess|undefined {
 if(!payloadJson)return;const p=JSON.parse(payloadJson);return p._access;
}
export function assertJobAccess(session:Session,payloadJson:string|null) {
 if(session.role==="ADMIN")return;
 const access=readJobAccess(payloadJson);
 if(!access||access.businessId!==session.businessId||access.userId!==session.userId||!access.permissions.every(p=>p!=="ADMIN"&&can(session,p))) throw new AppError("Tarea no disponible.",404,"NOT_FOUND");
}
