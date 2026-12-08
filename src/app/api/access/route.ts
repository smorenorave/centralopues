import bcrypt from "bcryptjs";
import { z } from "zod";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/auth";
import { withAuthorization, assertPermission } from "@/lib/authorization";
import { effectivePermissions, permissionCatalog, permissionKeys, profileTemplates } from "@/lib/access-policy";
import { AppError } from "@/lib/errors";
import { writeAudit } from "@/lib/audit";

const permission=z.string().refine(p=>permissionKeys.has(p),"Permiso desconocido");
const userInput=z.object({id:z.string().optional(),name:z.string().trim().min(2).max(100),email:z.email().toLowerCase(),password:z.string().min(12).max(72).optional(),role:z.enum(["ADMIN","STAFF"]),active:z.boolean(),roleIds:z.array(z.string()).max(30),overrides:z.record(permission,z.enum(["ALLOW","DENY"])),allowedServiceIds:z.array(z.string().min(1)).max(3000).nullable().optional(),appointmentScope:z.enum(["BUSINESS","ASSIGNED","OWN"])}).strict();
const input=z.discriminatedUnion("action",[
 z.object({action:z.literal("user"),user:userInput}).strict(),
 z.object({action:z.literal("role"),id:z.string().optional(),name:z.string().trim().min(2).max(80),permissions:z.array(permission).max(100)}).strict(),
 z.object({action:z.literal("revoke"),userId:z.string()}).strict(),
 z.object({action:z.literal("templates"),id:z.string().optional(),name:z.string().trim().min(2).max(80),productId:z.string(),durationMinutes:z.number().int().min(5).max(720),active:z.boolean()}).strict(),
 z.object({action:z.literal("seedProfiles")}).strict(),
]);
async function get() {
 const s=await requireSession();
 const [users,roles,templates,services,activity]=await Promise.all([
 db.user.findMany({where:{businessId:s.businessId},select:{id:true,name:true,email:true,role:true,active:true,appointmentScope:true,allowedServiceIds:true,accessOverrides:true,accessRoles:{select:{roleId:true,role:{select:{permissionsJson:true}}}},sessions:{where:{revokedAt:null,expiresAt:{gt:new Date()}},select:{id:true,createdAt:true,lastSeenAt:true}}},orderBy:{name:"asc"}}),
 db.accessRole.findMany({where:{businessId:s.businessId},orderBy:{name:"asc"}}),db.bookingTemplate.findMany({where:{businessId:s.businessId}}),
 db.product.findMany({where:{businessId:s.businessId,type:"SERVICE",active:true},select:{id:true,name:true}}),
 db.auditLog.findMany({where:{businessId:s.businessId,entity:"ACCESS"},orderBy:{createdAt:"desc"},take:100,select:{id:true,userId:true,action:true,summary:true,createdAt:true}}),
 ]);
 return NextResponse.json({users:users.map(u=>({id:u.id,name:u.name,email:u.email,role:u.role,active:u.active,appointmentScope:u.appointmentScope,allowedServiceIds:u.allowedServiceIds?JSON.parse(u.allowedServiceIds):null,roleIds:u.accessRoles.map(r=>r.roleId),overrides:JSON.parse(u.accessOverrides??"{}"),permissions:effectivePermissions(u.accessRoles.map(r=>JSON.parse(r.role.permissionsJson)),JSON.parse(u.accessOverrides??"{}")),sessions:u.sessions})),roles:roles.map(r=>({id:r.id,name:r.name,permissions:JSON.parse(r.permissionsJson)})),templates,services,activity,permissionCatalog});
}
async function post(request:Request) {
 const s=await requireSession(),data=input.parse(await request.json());
 const passwordHash=data.action==="user" && data.user.password ? await bcrypt.hash(data.user.password,12):undefined;
 await db.$transaction(async tx=>{
  await tx.$queryRaw`SELECT id FROM Business WHERE id = ${s.businessId} FOR UPDATE`;
  const current=await tx.user.findFirst({where:{id:s.userId,businessId:s.businessId,active:true}});
  if(!current) throw new AppError("Acceso revocado.",403);
  assertPermission({...current,allowedServiceIds:current.allowedServiceIds?JSON.parse(current.allowedServiceIds):null,userId:current.id},"ADMIN");
  if(data.action==="user") {
   const u=data.user;
   const existing=u.id?await tx.user.findFirst({where:{id:u.id,businessId:s.businessId}}):null;
   if(u.id&&!existing) throw new AppError("Usuario no encontrado.",404);
   if(!existing&&!passwordHash) throw new AppError("Define una contraseña de al menos 12 caracteres.",422);
   if(existing?.active&&existing.role==="ADMIN"&&(!u.active||u.role!=="ADMIN")&&await tx.user.count({where:{businessId:s.businessId,active:true,role:"ADMIN",id:{not:existing.id}}})===0) throw new AppError("El negocio debe conservar al menos un administrador activo.",409);
   const ids=[...new Set(u.roleIds)];
   if(await tx.accessRole.count({where:{id:{in:ids},businessId:s.businessId}})!==ids.length) throw new AppError("Perfil no disponible en este negocio.",422);
   const allowedServices=u.allowedServiceIds===undefined?undefined:u.allowedServiceIds===null?null:[...new Set(u.allowedServiceIds)];
   if(allowedServices&&await tx.product.count({where:{businessId:s.businessId,type:"SERVICE",id:{in:allowedServices}}})!==allowedServices.length)throw new AppError("Servicio no disponible en este negocio.",422);
   const values={...(allowedServices!==undefined?{allowedServiceIds:allowedServices===null?null:JSON.stringify(allowedServices)}:{}),name:u.name,email:u.email,role:u.role,active:u.active,appointmentScope:u.appointmentScope,accessOverrides:JSON.stringify(u.overrides),...(passwordHash?{passwordHash}:{})};
   const saved=existing?await tx.user.update({where:{id:existing.id},data:values}):await tx.user.create({data:{...values,businessId:s.businessId,passwordHash:passwordHash!}});
   await tx.userAccessRole.deleteMany({where:{userId:saved.id,businessId:s.businessId}});
   if(ids.length) await tx.userAccessRole.createMany({data:ids.map(roleId=>({roleId,userId:saved.id,businessId:s.businessId}))});
   if(existing) await tx.userSession.updateMany({where:{userId:saved.id,businessId:s.businessId,revokedAt:null},data:{revokedAt:new Date()}});
   await writeAudit(tx,{businessId:s.businessId,userId:s.userId,action:existing?"USER_ACCESS_UPDATED":"USER_CREATED",entity:"ACCESS",entityId:saved.id,summary:`${existing?"Actualizó":"Creó"} acceso de ${saved.email}`,data:{before:existing?{role:existing.role,active:existing.active,overrides:existing.accessOverrides,scope:existing.appointmentScope,allowedServiceIds:existing.allowedServiceIds}:null,after:{role:u.role,active:u.active,roleIds:ids,overrides:u.overrides,scope:u.appointmentScope,allowedServiceIds:saved.allowedServiceIds}}});
  } else if(data.action==="role") {
   if(data.id&&!await tx.accessRole.count({where:{id:data.id,businessId:s.businessId}})) throw new AppError("Perfil no encontrado.",404);
   const values={name:data.name,permissionsJson:JSON.stringify([...new Set(data.permissions)])};
   const role=data.id?await tx.accessRole.update({where:{id:data.id},data:values}):await tx.accessRole.create({data:{...values,businessId:s.businessId}});
   const members=await tx.userAccessRole.findMany({where:{roleId:role.id,businessId:s.businessId},select:{userId:true}});
   await tx.userSession.updateMany({where:{businessId:s.businessId,userId:{in:members.map(m=>m.userId)},revokedAt:null},data:{revokedAt:new Date()}});
   await writeAudit(tx,{businessId:s.businessId,userId:s.userId,action:"ROLE_UPDATED",entity:"ACCESS",entityId:role.id,summary:`Configuró perfil ${role.name}`,data:{permissions:data.permissions}});
  } else if(data.action==="revoke") {
   if(!await tx.user.count({where:{id:data.userId,businessId:s.businessId}})) throw new AppError("Usuario no encontrado.",404);
   await tx.userSession.updateMany({where:{userId:data.userId,businessId:s.businessId,revokedAt:null},data:{revokedAt:new Date()}});
   await writeAudit(tx,{businessId:s.businessId,userId:s.userId,action:"SESSIONS_REVOKED",entity:"ACCESS",entityId:data.userId,summary:"Cerró todas las sesiones del usuario"});
  } else if(data.action==="templates") {
   if(!await tx.product.count({where:{id:data.productId,businessId:s.businessId,type:"SERVICE",active:true}})) throw new AppError("Servicio no disponible.",422);
   if(data.id&&!await tx.bookingTemplate.count({where:{id:data.id,businessId:s.businessId}})) throw new AppError("Plantilla no encontrada.",404);
   const values={name:data.name,productId:data.productId,durationMinutes:data.durationMinutes,active:data.active};
   const template=data.id?await tx.bookingTemplate.update({where:{id:data.id},data:values}):await tx.bookingTemplate.create({data:{...values,businessId:s.businessId}});
   await writeAudit(tx,{businessId:s.businessId,userId:s.userId,action:"BOOKING_TEMPLATE_UPDATED",entity:"ACCESS",entityId:template.id,summary:`Configuró reserva operativa ${template.name}`});
  } else {
   for(const profile of Object.values(profileTemplates)) await tx.accessRole.upsert({where:{businessId_name:{businessId:s.businessId,name:profile.name}},create:{businessId:s.businessId,name:profile.name,permissionsJson:JSON.stringify(profile.permissions)},update:{}});
   await writeAudit(tx,{businessId:s.businessId,userId:s.userId,action:"PROFILES_CREATED",entity:"ACCESS",entityId:s.businessId,summary:"Añadió perfiles iniciales sin reemplazar personalizaciones"});
  }
 });
 return NextResponse.json({ok:true});
}
export const GET=withAuthorization("/api/access","GET",get);
export const POST=withAuthorization("/api/access","POST",post);
