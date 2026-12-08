"use client";

import { useEffect,useState } from "react";

type Result={current:number|null;reason:string;suggestions:{localStart:string;space:number}[];minutes:number};

export type CalendarItem={productId:string;durationMinutes?:number;price?:number;detail?:string};

export function LimitedAvailability({start,customerId,items,templateId,excludeId,onSelect,onStatus}:{start:string;customerId?:string;items?:CalendarItem[];templateId?:string;excludeId?:string;onSelect:(start:string)=>void;onStatus:(available:boolean)=>void}){

 const [result,setResult]=useState<Result>(),[message,setMessage]=useState("");

 const serialized=items?.length?JSON.stringify(items):undefined;

 useEffect(()=>{

  let active=true;setResult(undefined);onStatus(false);setMessage("Comprobando disponibilidad…");

  const timer=setTimeout(async()=>{try{

   if(!start||(!excludeId&&(!customerId||(!serialized&&!templateId)))){if(active)setMessage("Selecciona cliente, servicios y fecha para ver horarios disponibles.");return;}

   const query=new URLSearchParams({start});if(customerId)query.set("customerId",customerId);if(serialized)query.set("items",serialized);if(templateId)query.set("templateId",templateId);if(excludeId)query.set("excludeId",excludeId);

   const r=await fetch(`/api/calendar/availability?${query}`,{cache:"no-store"});const data=await r.json();if(!r.ok)throw new Error(data.error??"No se pudo comprobar el horario.");

   if(active){setResult(data);onStatus(!!data.current);setMessage(data.current?`Disponible · ${data.minutes} min · Espacio ${data.current}. Se confirma al guardar.`:data.reason);}

  }catch(e){if(active)setMessage((e as Error).message);}},250);

  return()=>{active=false;clearTimeout(timer);};

 },[start,customerId,serialized,templateId,excludeId,onStatus]);

 return <div className="note-box span-2"><p role="status">{message}</p>{!!result?.suggestions.length&&<><strong>Horarios disponibles</strong><div className="agenda-customer-results" style={{maxHeight:180,overflowY:"auto"}}>{result.suggestions.map(s=><button type="button" key={s.localStart} onClick={()=>onSelect(s.localStart)}>{s.localStart.slice(0,10).split("-").reverse().join("/")} · {s.localStart.slice(11)}</button>)}</div></>}</div>;

}
