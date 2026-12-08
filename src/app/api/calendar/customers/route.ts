import { customerWhere } from "@/lib/record-ownership";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { assertPermission, withAuthorization } from "@/lib/authorization";
import { can } from "@/lib/access-policy";
import { requireAppointmentsEnabled } from "@/lib/appointment-access";
import { writeAudit } from "@/lib/audit";
import { reauthorizeCalendar } from "@/lib/calendar-access";
import { lockSchedule, scheduleTransaction } from "@/lib/appointments";
async function get(request:Request) {
 const s=await requireSession();assertPermission(s,"appointments.customers.search");await requireAppointmentsEnabled(s.businessId);
 const search=new URL(request.url).searchParams.get("search")?.trim()??"";
 const records=await db.customer.findMany({where:{...customerWhere(s),active:true,...(search?{name:{contains:search.slice(0,100)}}:{})},select:{id:true,...(can(s,"appointments.name")?{name:true}:{}),...(can(s,"appointments.phone")?{phone:true}:{})},take:100,orderBy:{name:"asc"}});
 await writeAudit(db,{businessId:s.businessId,userId:s.userId,action:"CUSTOMER_LOOKUP",entity:"CALENDAR",entityId:s.businessId,summary:"Buscó clientes para una reserva"});
 return NextResponse.json(records);
}
async function post(request:Request) {
 const s=await requireSession();assertPermission(s,"appointments.customers.create");await requireAppointmentsEnabled(s.businessId);
 const input=z.object({name:z.string().trim().min(2).max(100),phone:z.string().trim().max(30).optional()}).strict().parse(await request.json());
 const customer=await scheduleTransaction(async tx=>{
  await lockSchedule(tx,s.businessId);const current=await reauthorizeCalendar(tx,s,"appointments.customers.create");
  const existing=input.phone?await tx.customer.findFirst({where:{...customerWhere(current),name:input.name,phone:input.phone,active:true},select:{id:true,name:true}}):null;
  const saved=existing??await tx.customer.create({data:{businessId:s.businessId,createdById:s.userId,...input},select:{id:true,name:true}});
  await writeAudit(tx,{businessId:s.businessId,userId:s.userId,action:"CUSTOMER_BASIC_CREATE",entity:"CALENDAR",entityId:saved.id,summary:"Alta básica de cliente"});
  return {id:saved.id,...(can(current,"appointments.name")?{name:saved.name}:{})};
 });return NextResponse.json(customer,{status:201});
}
export const GET=withAuthorization("/api/calendar/customers","GET",get);
export const POST=withAuthorization("/api/calendar/customers","POST",post);
