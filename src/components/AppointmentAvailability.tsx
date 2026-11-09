"use client";
import { useEffect, useState } from 'react';
import { fetchJson } from '@/lib/client';
import { localToUtc } from '@/lib/appointment-rules';
import { availableSlots, type SlotRecord } from '@/lib/available-slots';
export function AppointmentAvailability({start,minutes,spaces,timezone,excludeId,hours,onChooseTime,customerId,space,onSelect,pendingStarts="",initiallyCollapsed=false}:{start:string;minutes:number;spaces:number;timezone:string;excludeId?:string;hours:{day:number;start:string;end:string}[];onChooseTime:()=>void;customerId?:string;space?:number|null;onSelect?:(start:string,space:number)=>void;silent?:boolean;initiallyCollapsed?:boolean;pendingStarts?:string}){
 const [unavailable,setUnavailable]=useState(false);
 const [suggestionsCollapsed,setSuggestionsCollapsed]=useState(initiallyCollapsed);
 const [message,setMessage]=useState(''),[suggestions,setSuggestions]=useState<{localStart:string;space:number}[]>([]);
 useEffect(()=>{
  let active=true;
  setUnavailable(false);setSuggestions([]);setMessage('Comprobando disponibilidad…');
  const timer=setTimeout(async()=>{try{
   if(!minutes||!start){if(active)setMessage('Selecciona fecha y servicios para consultar disponibilidad.');return;}
   const a=localToUtc(`${start.slice(0,10)}T00:00`,timezone),end=new Date(a.getTime()+9*86400000);
   const records=await fetchJson<SlotRecord[]>(`/api/appointments?start=${a.toISOString()}&end=${end.toISOString()}`);
   for(const [i,date] of pendingStarts.split('|').filter(Boolean).entries()){
    const pending=localToUtc(date,timezone);
    records.push({id:`pending-${i}`,space:0,status:'SCHEDULED',customerId:customerId??'',startsAt:pending.toISOString(),endsAt:new Date(pending.getTime()+minutes*60000).toISOString()});
   }
   const result=availableSlots({start,minutes,spaces,timezone,hours,records,customerId,excludeId,space});
   if(!active)return;
   setUnavailable(!result.current);setSuggestions(result.suggestions);
   setMessage(result.current?`Espacio ${result.current} disponible. Se confirma al guardar.`:result.reason);
  }catch(e){if(active)setMessage((e as Error).message);}},350);
  return()=>{active=false;clearTimeout(timer);};
 },[start,minutes,spaces,timezone,excludeId,hours,customerId,space,pendingStarts]);
 return <div className="note-box span-2"><p role="status" className={unavailable?"alert danger agenda-availability-warning":undefined}>{message}</p>{onSelect&&minutes>0&&(suggestionsCollapsed?<button type="button" className="button secondary" aria-expanded={false} onClick={()=>setSuggestionsCollapsed(false)}>Ver sugerencias</button>:<><strong>Horarios sugeridos · {timezone}</strong><p>Puedes elegir cualquier hora disponible en el campo de fecha y hora. Estas sugerencias son opcionales.</p><button type="button" className="button secondary" onClick={onChooseTime}>Elegir hora manualmente</button>{suggestions.length?<div className="agenda-customer-results" style={{maxHeight:240,overflowY:'auto'}}>{suggestions.map(s=><button type="button" key={s.localStart} onClick={()=>{setSuggestionsCollapsed(true);onSelect(s.localStart,s.space);}}>{s.localStart.slice(0,10).split('-').reverse().join('/')} · {s.localStart.slice(11)} · Espacio {s.space}</button>)}</div>:<p>Sin sugerencias disponibles en los próximos 7 días.</p>}</>)}</div>;
}
