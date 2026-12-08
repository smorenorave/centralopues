import { NextResponse } from "next/server";

import { z } from "zod";

import { db } from "@/lib/db";

import { requireSession } from "@/lib/auth";

import { withAuthorization, assertPermission } from "@/lib/authorization";

import { calendarWhere } from "@/lib/calendar-access";

import { customerWhere, ownRecords } from "@/lib/record-ownership";

import { calendarItemsSchema, calendarServiceItems } from "@/lib/calendar-services";

import { availableSlots } from "@/lib/available-slots";

import { hoursSchema, localToUtc, reservedStates } from "@/lib/appointment-rules";

import { AppError } from "@/lib/errors";

import { requireAppointmentsEnabled } from "@/lib/appointment-access";

const input=z.object({start:z.string(),customerId:z.string().optional(),items:calendarItemsSchema.optional(),templateId:z.string().optional(),excludeId:z.string().optional()}).strict();

async function get(request:Request){

 const s=await requireSession();await requireAppointmentsEnabled(s.businessId);

 const q=new URL(request.url).searchParams;

 let items:unknown;try{items=q.has("items")?JSON.parse(q.get("items")!):undefined;}catch{throw new AppError("Servicios inválidos.",422);}

 const v=input.parse({start:q.get("start")??"",customerId:q.get("customerId")??undefined,items,templateId:q.get("templateId")??undefined,excludeId:q.get("excludeId")??undefined});

 assertPermission(s,v.excludeId?"appointments.reschedule":"appointments.create");

 const a=v.excludeId?await db.appointment.findFirst({where:{...calendarWhere(s),id:v.excludeId}}):null;

 if(v.excludeId&&!a)throw new AppError("Cita no encontrada.",404);

 const customerId=a?.customerId??v.customerId;

 if(!customerId||!await db.customer.count({where:{...customerWhere(s),id:customerId,active:true}}))throw new AppError("Selecciona un cliente disponible.",422);

 let minutes:number;

 if(a)minutes=(+a.endsAt-+a.startsAt)/60000;

 else if(ownRecords(s))minutes=(await calendarServiceItems(db,s.businessId,v.items??[],s)).reduce((n,i)=>n+i.durationMinutes,0);

 else {const t=v.templateId&&await db.bookingTemplate.findFirst({where:{id:v.templateId,businessId:s.businessId,active:true,...(s.role!=="ADMIN"&&s.allowedServiceIds!=null?{productId:{in:s.allowedServiceIds}}:{})}});if(!t)throw new AppError("Selecciona un tipo de reserva.",422);minutes=t.durationMinutes;}

 const [business,settings]=await Promise.all([db.business.findUniqueOrThrow({where:{id:s.businessId},select:{timezone:true}}),db.scheduleSettings.findUnique({where:{businessId:s.businessId}})]);

 if(!settings)throw new AppError("La agenda aún no está configurada.",422);

 let start:Date;try{start=localToUtc(`${v.start.slice(0,10)}T00:00`,business.timezone);localToUtc(v.start,business.timezone);}catch{throw new AppError("Fecha u hora inválida.",422);}

 const records=await db.appointment.findMany({where:{businessId:s.businessId,status:{in:reservedStates},startsAt:{lt:new Date(+start+9*86400000)},endsAt:{gt:start}},select:{id:true,space:true,status:true,customerId:true,startsAt:true,endsAt:true}});

 const result=availableSlots({start:v.start,minutes,spaces:settings.spaces,timezone:business.timezone,hours:hoursSchema.parse(JSON.parse(settings.hoursJson)),records:records.map(r=>({...r,startsAt:r.startsAt.toISOString(),endsAt:r.endsAt.toISOString()})),customerId,excludeId:a?.id,space:a?.space});

 // Return only availability; no foreign appointment IDs, customers or occupied intervals.

 return NextResponse.json({...result,minutes},{headers:{"Cache-Control":"no-store, private"}});

}

export const GET=withAuthorization("/api/calendar/availability","GET",get);
