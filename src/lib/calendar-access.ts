import type { Prisma } from "@/generated/prisma-client";

import type { Session } from "./session-token";

import { can, effectivePermissions } from "./access-policy";

import { assertPermission } from "./authorization";

import { AppError } from "./errors";

import { ownRecords } from "./record-ownership";



export function calendarWhere(s:Session):Prisma.AppointmentWhereInput { return {businessId:s.businessId,...(ownRecords(s)?{createdById:s.userId,customer:{createdById:s.userId}}:s.role!=="ADMIN"&&s.appointmentScope==="ASSIGNED"?{professionalId:s.userId}:{})}; }

export function calendarSelect(s:Session) {

 return {id:true,...(ownRecords(s)?{items:{select:{name:true,durationMinutes:true,...(can(s,"appointments.price.override")?{price:true}:{})}}}:{}),startsAt:true,endsAt:true,space:true,status:true,version:true,

 ...(can(s,"appointments.notes.read")?{operationalNotes:true}:{}),

 ...(can(s,"appointments.name")||can(s,"appointments.phone")?{customer:{select:{...(can(s,"appointments.name")?{name:true}:{}),...(can(s,"appointments.phone")?{phone:true}:{})}}}:{}),

 } satisfies Prisma.AppointmentSelect;

}

// Caller holds the business row lock. Access edits acquire the same lock.

export async function reauthorizeCalendar(tx:Prisma.TransactionClient,s:Session,permission:string) {

 const u=await tx.user.findFirst({where:{id:s.userId,businessId:s.businessId,active:true,business:{active:true,deletedAt:null}},include:{accessRoles:{include:{role:true}}}});

 const live=s.sessionId&&await tx.userSession.count({where:{id:s.sessionId,userId:s.userId,businessId:s.businessId,revokedAt:null,expiresAt:{gt:new Date()}}});

 if(!u||!live) throw new AppError("Tu acceso fue revocado.",401);

 const current={...s,allowedServiceIds:u.allowedServiceIds?JSON.parse(u.allowedServiceIds):null,role:u.role,appointmentScope:u.appointmentScope,permissions:effectivePermissions(u.accessRoles.map(r=>JSON.parse(r.role.permissionsJson)),JSON.parse(u.accessOverrides??"{}"))};

 assertPermission(current,"appointments.read"); assertPermission(current,permission); return current;

}
