import { z } from "zod";

import type { Prisma } from "@/generated/prisma-client";

import { can, serviceAllowed, type Access } from "./access-policy";

import { AppError } from "./app-error";

export const appointmentPriceSchema=z.number().finite().min(0).max(999999999).multipleOf(0.01);

export const calendarItemsSchema=z.array(z.object({productId:z.string().min(1),detail:z.string().trim().min(1).max(120).optional(),price:appointmentPriceSchema.optional(),durationMinutes:z.number().int().min(5).max(720).optional()}).strict()).min(1).max(20);

export async function calendarServiceItems(tx:Pick<Prisma.TransactionClient,"product">,businessId:string,raw:z.infer<typeof calendarItemsSchema>,access:Access) {

 const input=calendarItemsSchema.parse(raw);
 if(input.some(i=>!serviceAllowed(access,i.productId)))throw new AppError("Servicio no disponible para este usuario.",403);

 const services=await tx.product.findMany({where:{businessId,id:{in:input.map(i=>i.productId)},type:"SERVICE",active:true},select:{id:true,appointmentValuesRequired:true,bookingProfile:{select:{durationMinutes:true}}}});

 const items=input.map(i=>{

  const service=services.find(s=>s.id===i.productId);

  if(!service)throw new AppError("Servicio no disponible.",422);

  if(i.detail!==undefined&&(!service.appointmentValuesRequired||!can(access,"appointments.service.detail")))throw new AppError("No tienes permiso para especificar esta valoración.",403);
  const configured=service.appointmentValuesRequired?undefined:service.bookingProfile?.durationMinutes;

  if(service.appointmentValuesRequired&&(i.price===undefined||i.durationMinutes===undefined))throw new AppError("Completa el precio y la duración para esta cita.",422);

  if(i.price!==undefined&&!can(access,"appointments.price.override"))throw new AppError("No tienes permiso para cambiar el precio de esta cita.",403);

  if(i.durationMinutes!==undefined&&i.durationMinutes!==configured&&!can(access,"appointments.duration.override"))throw new AppError("No tienes permiso para cambiar la duración de esta cita.",403);

  const durationMinutes=can(access,"appointments.duration.override")?(i.durationMinutes??configured):configured;

  if(!durationMinutes)throw new AppError("Indica la duración del servicio antes de agendar.",422);

  if(service.bookingProfile&&i.durationMinutes!==undefined&&i.durationMinutes!==durationMinutes)throw new AppError("La duración del servicio cambió. Actualiza la agenda.",409);

  return {productId:i.productId,durationMinutes,bondLineId:null,...(i.detail!==undefined?{detail:i.detail}:{}),...(i.price!==undefined?{price:i.price}:{})};

 });

 if(items.reduce((n,i)=>n+i.durationMinutes,0)>720)throw new AppError("La cita no puede superar 12 horas.",422);

 return items;

}
