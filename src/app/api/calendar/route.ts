import { NextResponse } from "next/server";

import { z } from "zod";

import { db } from "@/lib/db";

import { requireSession } from "@/lib/auth";

import { withAuthorization, assertPermission } from "@/lib/authorization";

import { can, serviceFilter } from "@/lib/access-policy";

import { calendarSelect, calendarWhere, reauthorizeCalendar } from "@/lib/calendar-access";

import { requireAppointmentsEnabled } from "@/lib/appointment-access";

import { lockSchedule, saveAppointment, scheduleTransaction } from "@/lib/appointments";

import { hoursSchema, localToUtc, reservedStates, withinHours } from "@/lib/appointment-rules";

import { AppError } from "@/lib/errors";

import { writeAudit } from "@/lib/audit";

import { calendarItemsSchema, calendarServiceItems } from "@/lib/calendar-services";

import { ownRecords, customerWhere } from "@/lib/record-ownership";



const create=z.object({customerId:z.string(),templateId:z.string().optional(),items:calendarItemsSchema.optional(),localStart:z.string(),requestKey:z.string().min(8).max(100),space:z.number().int().min(1).max(100).nullable().default(null),notes:z.string().max(2000).optional()}).strict();

const change=z.object({id:z.string(),version:z.number().int().positive(),action:z.enum(["reschedule","update","cancel","archive"]),localStart:z.string().optional(),space:z.number().int().min(1).max(100).optional(),notes:z.string().max(2000).optional()}).strict();

async function get(request:Request) {

 const s=await requireSession();await requireAppointmentsEnabled(s.businessId);

 const q=new URL(request.url).searchParams,start=new Date(q.get("start")??""),end=new Date(q.get("end")??"");

 if(!Number.isFinite(+start)||!Number.isFinite(+end)||end<=start||+end-+start>45*86400000) throw new AppError("Elige un intervalo de hasta 44 días.",422);

 const [appointments,occupied,templates,settings,services]=await Promise.all([

 db.appointment.findMany({where:{...calendarWhere(s),startsAt:{lt:end},endsAt:{gt:start},status:{not:"ARCHIVED"}},select:calendarSelect(s),orderBy:{startsAt:"asc"},take:1000}),

 ownRecords(s)&&!can(s,"appointments.occupied.read")?[]:db.appointment.findMany({where:{businessId:s.businessId,...(ownRecords(s)?{NOT:calendarWhere(s)}:{}),startsAt:{lt:end},endsAt:{gt:start},status:{in:reservedStates}},select:{startsAt:true,endsAt:true,space:true},take:2000}),

 can(s,"appointments.create")&&!ownRecords(s)?db.bookingTemplate.findMany({where:{businessId:s.businessId,active:true,...(s.role!=="ADMIN"&&s.allowedServiceIds!=null?{productId:{in:s.allowedServiceIds}}:{})},select:{id:true,name:true,durationMinutes:true}}):[],

 db.scheduleSettings.findUnique({where:{businessId:s.businessId},select:{spaces:true,hoursJson:true}}),

 ownRecords(s)&&can(s,"appointments.create")?db.product.findMany({where:{businessId:s.businessId,type:"SERVICE",active:true,...serviceFilter(s)},select:{id:true,name:true,appointmentValuesRequired:true,...(can(s,"appointments.price.override")?{price:true}:{}),bookingProfile:{select:{durationMinutes:true}}},orderBy:{name:"asc"}}):[],

 ]);

 await writeAudit(db,{businessId:s.businessId,userId:s.userId,action:"CALENDAR_READ",entity:"CALENDAR",entityId:s.businessId,summary:"Consultó agenda operativa"});

 return NextResponse.json({appointments,occupied,templates,spaces:settings?.spaces??0,hours:settings?hoursSchema.parse(JSON.parse(settings.hoursJson)):[],services:services.map(p=>({id:p.id,name:p.name,appointmentValuesRequired:p.appointmentValuesRequired,durationMinutes:p.appointmentValuesRequired?null:p.bookingProfile?.durationMinutes??null,...(can(s,"appointments.price.override")?{price:p.appointmentValuesRequired?null:Number(p.price)}:{})}))});

}

async function post(request:Request) {

 const s=await requireSession(),v=create.parse(await request.json());

 const result=await scheduleTransaction(async tx=>{

  await lockSchedule(tx,s.businessId);const current=await reauthorizeCalendar(tx,s,"appointments.create");

  if(v.notes!==undefined) assertPermission(current,"appointments.notes.update");

  await requireAppointmentsEnabled(s.businessId,tx);

  if(!await tx.customer.count({where:{...customerWhere(current),id:v.customerId,active:true}})) throw new AppError("Cliente no disponible.",422);

  // Replays must not mutate an existing booking or disclose one outside the user's scope.

  const prior=await tx.appointment.findFirst({where:{businessId:s.businessId,requestKey:v.requestKey},select:{id:true,professionalId:true}});

  if(prior) {

   const visible=await tx.appointment.findFirst({where:{...calendarWhere(current),id:prior.id},select:calendarSelect(current)});

   if(!visible) throw new AppError("Reserva no disponible.",404);return visible;

  }

  if(ownRecords(current)) {

   const items=await calendarServiceItems(tx,s.businessId,v.items??[],current);

   const saved=await saveAppointment(current,{customerId:v.customerId,localStart:v.localStart,space:v.space,requestKey:v.requestKey,notes:"",items},undefined,undefined,tx);

   await tx.appointment.update({where:{id:saved.id},data:{operationalNotes:v.notes??null}});

   return tx.appointment.findFirstOrThrow({where:{...calendarWhere(current),id:saved.id},select:calendarSelect(current)});

  }

  const template=v.templateId&&await tx.bookingTemplate.findFirst({where:{id:v.templateId,businessId:s.businessId,active:true}});

  if(!template) throw new AppError("Tipo de reserva no disponible.",422);

  const saved=await saveAppointment(current,{customerId:v.customerId,localStart:v.localStart,space:v.space,requestKey:v.requestKey,notes:"",items:[{productId:template.productId,durationMinutes:template.durationMinutes,bondLineId:null}]},undefined,undefined,tx);

  await tx.appointment.update({where:{id:saved.id},data:{operationalNotes:v.notes??null,...(current.appointmentScope==="ASSIGNED"?{professionalId:current.userId}:{})}});

  return tx.appointment.findFirstOrThrow({where:{...calendarWhere(current),id:saved.id},select:calendarSelect(current)});

 });

 return NextResponse.json(result,{status:201});

}

async function patch(request:Request) {

 const s=await requireSession(),v=change.parse(await request.json());

 const result=await scheduleTransaction(async tx=>{

  await lockSchedule(tx,s.businessId);

  const permission=v.action==="archive"?"appointments.delete":`appointments.${v.action}`;

  const current=await reauthorizeCalendar(tx,s,permission);await requireAppointmentsEnabled(s.businessId,tx);

  if(v.notes!==undefined) assertPermission(current,"appointments.notes.update");

  if(v.action!=="reschedule"&&(v.localStart!==undefined||v.space!==undefined)) throw new AppError("Reprogramar requiere su permiso específico.",422);

  if(["cancel","archive"].includes(v.action)&&v.notes!==undefined) throw new AppError("Operación inválida.",422);

  const a=await tx.appointment.findFirst({where:{...calendarWhere(current),id:v.id}});

  if(!a) throw new AppError("Cita no encontrada.",404);

  if(a.version!==v.version) throw new AppError("La cita cambió. Actualiza la agenda.",409);

  if(v.action==="archive"?!["CANCELLED","NO_SHOW"].includes(a.status):a.status!=="SCHEDULED") throw new AppError("La cita no permite esta operación en su estado actual.",409);

  const data: {startsAt?:Date;endsAt?:Date;space?:number;status?:string;operationalNotes?:string;version:{increment:number}}={version:{increment:1}};

  if(v.action==="reschedule") {

   if(!v.localStart) throw new AppError("Indica fecha y hora.",422);

   const [business,settings]=await Promise.all([tx.business.findUniqueOrThrow({where:{id:s.businessId},select:{timezone:true}}),tx.scheduleSettings.findUnique({where:{businessId:s.businessId}})]);

   if(!settings) throw new AppError("La agenda aún no está configurada.",422);

   let start:Date;try{start=localToUtc(v.localStart,business.timezone);}catch{throw new AppError("Fecha u hora inválida.",422);}

   const end=new Date(+start+(+a.endsAt-+a.startsAt)),space=v.space??a.space;

   if(space>settings.spaces||!withinHours(start,end,business.timezone,hoursSchema.parse(JSON.parse(settings.hoursJson)))) throw new AppError("Horario no disponible.",409);

   if(await tx.consentSignature.count({where:{businessId:s.businessId,appointmentId:a.id}})) throw new AppError("Esta cita requiere revisión administrativa para reprogramarse.",409);

   const busy=await tx.appointment.count({where:{businessId:s.businessId,id:{not:a.id},status:{in:reservedStates},startsAt:{lt:end},endsAt:{gt:start},OR:[{space},{customerId:a.customerId},...(a.professionalId?[{professionalId:a.professionalId}]:[])]}});

   if(busy) throw new AppError("Horario no disponible.",409);

   Object.assign(data,{startsAt:start,endsAt:end,space});

  }

  if(v.action==="cancel") data.status="CANCELLED";

  if(v.action==="archive") data.status="ARCHIVED";

  if(v.notes!==undefined) data.operationalNotes=v.notes;

  await tx.appointment.update({where:{id:a.id},data});

  await tx.appointmentEvent.create({data:{businessId:s.businessId,appointmentId:a.id,userId:s.userId,action:v.action.toUpperCase()}});

  await writeAudit(tx,{businessId:s.businessId,userId:s.userId,action:v.action.toUpperCase(),entity:"CALENDAR",entityId:a.id,summary:`Agenda operativa: ${v.action}`});

  return tx.appointment.findFirstOrThrow({where:{...calendarWhere(current),id:a.id},select:calendarSelect(current)});

 });

 return NextResponse.json(result);

}

export const GET=withAuthorization("/api/calendar","GET",get);

export const POST=withAuthorization("/api/calendar","POST",post);

export const PATCH=withAuthorization("/api/calendar","PATCH",patch);
