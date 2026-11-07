import { localToUtc, localTime, reservedStates, withinHours } from './appointment-rules';
export type SlotRecord={id:string;space:number;status:string;customerId:string;startsAt:string;endsAt:string};
export function availableSlots({start,minutes,spaces,timezone,hours,records,customerId,excludeId,space}:{start:string;minutes:number;spaces:number;timezone:string;hours:{day:number;start:string;end:string}[];records:SlotRecord[];customerId?:string;excludeId?:string;space?:number|null}) {
 const origin=localToUtc(start,timezone),now=new Date();
 const check=(a:Date)=>{
  const b=new Date(a.getTime()+minutes*60000);
  if(!withinHours(a,b,timezone,hours))return {space:null,reason:'La duración completa de la cita queda fuera del horario de atención o atraviesa un descanso.'};
  const busy=records.filter(r=>r.id!==excludeId&&reservedStates.includes(r.status)&&new Date(r.startsAt)<b&&new Date(r.endsAt)>a);
  if(customerId&&busy.some(r=>r.customerId===customerId))return {space:null,reason:'El cliente ya tiene una cita que coincide con este horario.'};
  const free=Array.from({length:spaces},(_,i)=>i+1).find(n=>(!space||space===n)&&!busy.some(r=>r.space===n))??null;
  return {space:free,reason:free?'':space?'El espacio seleccionado está ocupado. Puedes elegir asignación automática u otra hora.':'Todos los espacios están ocupados durante este intervalo.'};
 };
 const current=check(origin),suggestions:{localStart:string;space:number}[]=[];
 // Scan the entire local day, including earlier options. Suggestions never validate the selected time.
 const day=start.slice(0,10),midnight=localToUtc(`${day}T00:00`,timezone);
 for(let stamp=Math.max(midnight.getTime(),Math.ceil(now.getTime()/900000)*900000);stamp<midnight.getTime()+8*86400000;stamp+=900000){
  const a=new Date(stamp),local=localTime(a,timezone);
  if(suggestions.length&&local.slice(0,10)!==suggestions[0].localStart.slice(0,10))break;
  if(stamp===origin.getTime())continue;
  const free=check(a).space;
  if(free)suggestions.push({localStart:local,space:free});
 }
 return {current:current.space,reason:current.reason,suggestions};
}
