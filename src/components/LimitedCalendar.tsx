"use client";

import { useCallback, useEffect, useState } from "react";

import { useBusinessPreferences } from "./BusinessPreferences";

import { can } from "@/lib/access-policy";

import { Modal } from "./Modal";

import { LimitedAgendaGrid, calendarDays, shiftDay } from "./LimitedAgendaGrid";

import { LimitedAvailability, type CalendarItem } from "./LimitedAvailability";

import { localTime, localToUtc } from "@/lib/appointment-rules";

type Appointment={items?:{name:string;durationMinutes:number;price?:number|string}[];id:string;startsAt:string;endsAt:string;space:number;status:string;version:number;operationalNotes?:string|null;customer?:{name?:string;phone?:string}};

type Customer={id:string;name?:string;phone?:string};

type Data={hours:{day:number;start:string;end:string}[];services:{id:string;name:string;durationMinutes:number|null;price?:number|null;appointmentValuesRequired:boolean}[];appointments:Appointment[];occupied:{startsAt:string;endsAt:string;space:number}[];templates:{id:string;name:string;durationMinutes:number}[];spaces:number};

async function api<T>(url:string,body?:unknown,method="POST"):Promise<T>{const r=await fetch(url,body?{method,headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}:{cache:"no-store"});const d=await r.json();if(!r.ok)throw new Error(d.error??"No se pudo realizar la operación.");return d;}

export function LimitedCalendar(){

 const prefs=useBusinessPreferences(),own=prefs.appointmentScope==="OWN",allowed=(p:string)=>can(prefs,p);

 const [date,setDate]=useState(()=>localTime(new Date(),prefs.timezone).slice(0,10)),[data,setData]=useState<Data>(),[error,setError]=useState(""),[busy,setBusy]=useState(false),[message,setMessage]=useState("");

 const [query,setQuery]=useState(""),[customers,setCustomers]=useState<Customer[]>([]),[customerId,setCustomerId]=useState(""),[templateId,setTemplateId]=useState(""),[start,setStart]=useState(""),[notes,setNotes]=useState(""),[requestKey,setRequestKey]=useState(()=>crypto.randomUUID());

 const [selectedCustomer,setSelectedCustomer]=useState<Customer>(),[customerLoading,setCustomerLoading]=useState(false),[customerError,setCustomerError]=useState("");

 const canSearch=allowed("appointments.customers.search");

 const [items,setItems]=useState<CalendarItem[]>([]),[serviceQuery,setServiceQuery]=useState(""),[creating,setCreating]=useState(false),[view,setView]=useState("week"),[available,setAvailable]=useState(false),[editAvailable,setEditAvailable]=useState(false);

 const [selected,setSelected]=useState<Appointment>(),[editStart,setEditStart]=useState(""),[editNotes,setEditNotes]=useState(""),[newName,setNewName]=useState(""),[newPhone,setNewPhone]=useState("");

 function navigate(direction:number){if(view!=="month"){setDate(shiftDay(date,direction*(view==="week"?7:1)));return;}const d=new Date(`${date.slice(0,7)}-01T12:00:00Z`);d.setUTCMonth(d.getUTCMonth()+direction);setDate(d.toISOString().slice(0,10));}

 const days=calendarDays(date,view),from=days[0],until=shiftDay(days[days.length-1],1);

 const load=useCallback(async()=>{const a=localToUtc(`${from}T00:00`,prefs.timezone),b=localToUtc(`${until}T00:00`,prefs.timezone);setData(await api<Data>(`/api/calendar?start=${a.toISOString()}&end=${b.toISOString()}`));},[from,until,prefs.timezone]);

 function openCreate(time=`${date}T10:00`){setStart(time);setItems([]);setCustomerId("");setSelectedCustomer(undefined);setCustomers([]);setNotes("");setQuery("");setError("");setRequestKey(crypto.randomUUID());setAvailable(false);setCreating(true);}

 function openDetail(a:Appointment){setEditAvailable(false);setSelected(a);setEditStart(localTime(a.startsAt,prefs.timezone));setEditNotes(a.operationalNotes??"");}

 const chooseStart=(value:string)=>{setAvailable(false);setStart(value);};

 const chooseEditStart=(value:string)=>{setEditAvailable(false);setEditStart(value);};

 useEffect(()=>{load().catch(e=>setError(e.message));},[load]);

 async function run(task:()=>Promise<void>){setBusy(true);setError("");setMessage("");try{await task();await load();setMessage("Cambio guardado.");}catch(e){setError(e instanceof Error?e.message:"No se pudo guardar.");}finally{setBusy(false);}}

 useEffect(()=>{

  if(!creating||!canSearch)return;

  let current=true;const controller=new AbortController();

  setCustomerLoading(true);setCustomerError("");setCustomers([]);

  const term=query.trim();

  const timer=setTimeout(async()=>{

   try{

    const response=await fetch(`/api/calendar/customers?search=${encodeURIComponent(term)}`,{cache:"no-store",signal:controller.signal});

    const result=await response.json();if(!response.ok)throw new Error(result.error??"No se pudieron cargar los clientes.");

    if(current)setCustomers(result);

   }catch(e){if(current)setCustomerError((e as Error).message);}

   finally{if(current)setCustomerLoading(false);}

  },term.length>0?200:0);

  return()=>{current=false;clearTimeout(timer);controller.abort();};

 },[query,creating,canSearch]);

 function chooseCustomer(c:Customer){setCustomerId(c.id);setSelectedCustomer(c);setAvailable(false);}

 const customerOptions=selectedCustomer&&!customers.some(c=>c.id===selectedCustomer.id)?[selectedCustomer,...customers]:customers;

 const occupied=data?.occupied.filter(a=>localTime(a.startsAt,prefs.timezone).slice(0,10)===date)??[];

 return <div className="stack"><header><h1>Calendario</h1><p>Agenda operativa · {prefs.timezone}{own?" · Solo mis citas y clientes":prefs.appointmentScope==="ASSIGNED"?" · Solo citas asignadas":""}</p></header>

 {error&&<p className="alert danger" role="alert">{error}</p>}{message&&<p className="alert" role="status">{message}</p>}

 <div className="toolbar"><div className="page-button-group"><button className="button secondary" onClick={()=>navigate(-1)}>Anterior</button><button className="button secondary" onClick={()=>setDate(localTime(new Date(),prefs.timezone).slice(0,10))}>Hoy</button><button className="button secondary" onClick={()=>navigate(1)}>Siguiente</button></div><input aria-label="Fecha de agenda" type="date" value={date} onChange={e=>{if(e.target.value)setDate(e.target.value);}}/><div className="page-button-group">{[["day","Día"],["week","Semana"],["month","Mes"]].map(([v,label])=><button className={`button ${view===v?"primary":"secondary"}`} key={v} onClick={()=>setView(v)} aria-pressed={view===v}>{label}</button>)}</div>{allowed("appointments.create")&&<button className="button primary" disabled={!data?.spaces} onClick={()=>openCreate()}>Nueva cita</button>}</div>

 <p className="muted">Selecciona un horario para reservar. La disponibilidad se comprueba al elegir los servicios. Los bloques «Ocupado» no muestran datos de otras citas.</p>

 {data?<LimitedAgendaGrid days={days} view={view} entries={data.appointments} occupied={own?data.occupied:[]} hours={data.hours} timezone={prefs.timezone} canCreate={allowed("appointments.create")&&!!data.spaces} onCreate={openCreate} onSelect={openDetail}/>:<p>Cargando calendario...</p>}

 {selected&&<Modal title="Gestionar cita" size="wide" onClose={()=>setSelected(undefined)}><section><p>{selected.items?.map(i=>`${i.name} (${i.durationMinutes} min)${i.price!==undefined?` · ${i.price} ${prefs.currency}`:""}`).join(" + ")}</p><button className="button" onClick={()=>setSelected(undefined)}>Cerrar detalle</button>{allowed("appointments.notes.read")&&<p>Notas operativas: {selected.operationalNotes||"Sin notas"}</p>}

 {selected.status==="SCHEDULED"&&<><label className="field"><span>Fecha y hora</span><input type="datetime-local" value={editStart} onChange={e=>chooseEditStart(e.target.value)} disabled={!allowed("appointments.reschedule")}/></label>{allowed("appointments.reschedule")&&<LimitedAvailability start={editStart} excludeId={selected.id} onSelect={chooseEditStart} onStatus={setEditAvailable}/>}

 {allowed("appointments.reschedule")&&<button disabled={busy||!editAvailable} className="button" onClick={()=>run(async()=>{await api("/api/calendar",{id:selected.id,version:selected.version,action:"reschedule",localStart:editStart},"PATCH");setSelected(undefined);})}>Reprogramar</button>}

 {allowed("appointments.update")&&allowed("appointments.notes.update")&&<><label className="field"><span>Nota operativa nueva (reemplaza la anterior)</span><textarea value={editNotes} onChange={e=>setEditNotes(e.target.value)}/></label><button disabled={busy} className="button" onClick={()=>run(async()=>{await api("/api/calendar",{id:selected.id,version:selected.version,action:"update",notes:editNotes},"PATCH");setSelected(undefined);})}>Guardar nota</button></>}

 {allowed("appointments.cancel")&&<button disabled={busy} className="button danger" onClick={()=>{if(window.confirm("¿Cancelar esta cita?"))void run(async()=>{await api("/api/calendar",{id:selected.id,version:selected.version,action:"cancel"},"PATCH");setSelected(undefined);});}}>Cancelar cita</button>}</>}

 {allowed("appointments.delete")&&["CANCELLED","NO_SHOW"].includes(selected.status)&&<button disabled={busy} className="button" onClick={()=>run(async()=>{await api("/api/calendar",{id:selected.id,version:selected.version,action:"archive"},"PATCH");setSelected(undefined);})}>Archivar cita</button>}</section></Modal>}

 {allowed("appointments.create")&&<Modal open={creating} title="Nueva cita" size="wide" onClose={()=>setCreating(false)} description={`Fecha y hora de ${prefs.timezone}`}><section><h2>Reservar servicios</h2>{error&&<p className="alert danger" role="alert">{error}</p>}<details><summary>Horario de atención</summary>{data?.hours.map((h,i)=><p key={i}>{["Domingo","Lunes","Martes","Miércoles","Jueves","Viernes","Sábado"][h.day]}: {h.start} - {h.end}</p>)}</details>{!own&&!data?.templates.length&&<p>El administrador debe crear tipos de reserva en Usuarios y permisos.</p>}

 {canSearch&&<><label className="field"><span>Buscar cliente por nombre</span><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Escribe el nombre del cliente"/></label><div aria-live="polite">{customerLoading?<p>Buscando clientes…</p>:customerError?<p className="alert danger">{customerError}</p>:<>{query.trim().length>0&&<div className="agenda-customer-results">{customers.slice(0,20).map((c,i)=><button type="button" key={c.id} aria-pressed={customerId===c.id} onClick={()=>chooseCustomer(c)}><strong>{c.name??`Cliente ${i+1}`}{customerId===c.id?" · Seleccionado":""}</strong>{c.phone&&<small>{c.phone}</small>}</button>)}</div>}{!customers.length&&<p>{query.trim().length>0?"No encontramos clientes con ese nombre.":"Todavía no tienes clientes disponibles. Puedes registrar uno aquí."}</p>}{customers.length>=100&&<small>Mostrando los primeros 100 clientes. Escribe el nombre para precisar la búsqueda.</small>}</>}</div></>}



 <form className="form-grid" onSubmit={e=>{e.preventDefault();void run(async()=>{await api("/api/calendar",{customerId,...(own?{items}:{templateId}),localStart:start,requestKey,...(allowed("appointments.notes.update")?{notes}:{})});setRequestKey(crypto.randomUUID());setNotes("");setCreating(false);setDate(start.slice(0,10));});}}>

 <label className="field"><span>Cliente</span><select value={customerId} onChange={e=>{const c=customerOptions.find(c=>c.id===e.target.value);if(c)chooseCustomer(c);else{setCustomerId("");setSelectedCustomer(undefined);setAvailable(false);}}} required><option value="">Selecciona un cliente</option>{customerOptions.map((c,i)=><option key={c.id} value={c.id}>{c.name??`Cliente ${i+1}`}{c.phone?` · ${c.phone}`:""}</option>)}</select></label>

 {own?<section className="booking-section booking-services span-2"><h3>Servicios disponibles</h3>{(allowed("appointments.price.override")||allowed("appointments.duration.override"))&&<p>Los cambios de precio y duración se aplican solo a esta cita.</p>}<label className="field"><span>Buscar servicio</span><input value={serviceQuery} onChange={e=>setServiceQuery(e.target.value)}/></label><div className="agenda-service-picker">{data?.services.filter(s=>s.name.toLowerCase().includes(serviceQuery.toLowerCase())).map(s=><button type="button" key={s.id} disabled={items.some(i=>i.productId===s.id)} onClick={()=>{setAvailable(false);setItems([...items,{productId:s.id,durationMinutes:s.durationMinutes??undefined}]);}}><strong>{s.name}</strong><small>{s.durationMinutes?`${s.durationMinutes} min`:"Indicar duración al seleccionar"}</small></button>)}</div>{!data?.services.length&&<p>No hay servicios activos.</p>}{items.map(item=>{const service=data?.services.find(s=>s.id===item.productId);return <div className="agenda-selected-service" key={item.productId}><strong>{service?.name}</strong>{service?.appointmentValuesRequired&&allowed("appointments.service.detail")&&<label className="field"><span>¿De qué es la valoración?</span><input maxLength={120} placeholder="Ej.: masaje relajante" value={item.detail??""} onChange={e=>{setAvailable(false);setItems(items.map(i=>i.productId===item.productId?{...i,detail:e.target.value.trim()?e.target.value:undefined}:i));}}/><small>{service.name}{item.detail?.trim()?`: ${item.detail.trim()}`:""}</small></label>}<label className="field"><span>Minutos{!service?.durationMinutes?" (sin configurar)":""}</span><input type="number" required min={5} max={720} value={item.durationMinutes??""} readOnly={!allowed("appointments.duration.override")} onChange={e=>{setAvailable(false);setItems(items.map(i=>i.productId===item.productId?{...i,durationMinutes:e.target.value?Number(e.target.value):undefined}:i));}}/></label>{allowed("appointments.price.override")&&<label className="field"><span>Precio de esta cita ({prefs.currency})</span><input type="number" min={0} max={999999999} step="0.01" required={service?.appointmentValuesRequired} value={item.price??""} placeholder={service?.price?.toString()} onChange={e=>{setAvailable(false);setItems(items.map(i=>i.productId===item.productId?{...i,price:e.target.value===""?undefined:Number(e.target.value)}:i));}}/><small>{service?.appointmentValuesRequired?"Obligatorio para esta cita.":"Vacío: precio habitual con promociones aplicables."}</small></label>}<button type="button" className="button secondary" onClick={()=>{setAvailable(false);setItems(items.filter(i=>i.productId!==item.productId));}}>Quitar</button></div>;})}<p>Duración total: {items.reduce((n,i)=>n+(i.durationMinutes??0),0)} minutos</p></section>:<label className="field"><span>Tipo de reserva</span><select value={templateId} onChange={e=>{setTemplateId(e.target.value);setAvailable(false);}} required><option value="">Selecciona una reserva</option>{data?.templates.map(t=><option key={t.id} value={t.id}>{t.name} · {t.durationMinutes} min</option>)}</select></label>}

 <LimitedAvailability start={start} customerId={customerId} items={own?items:undefined} templateId={!own?templateId:undefined} onSelect={chooseStart} onStatus={setAvailable}/>

 <label className="field"><span>Fecha y hora ({prefs.timezone})</span><input type="datetime-local" value={start} onChange={e=>chooseStart(e.target.value)} required/></label>{allowed("appointments.notes.update")&&<label className="field"><span>Notas operativas</span><textarea maxLength={2000} value={notes} onChange={e=>setNotes(e.target.value)}/></label>}<button className="button primary" disabled={busy||!data?.spaces||!available||(own&&!items.length)}>Crear cita</button></form>

 {allowed("appointments.customers.create")&&<form className="form-grid" onSubmit={e=>{e.preventDefault();void run(async()=>{const c=await api<Customer>("/api/calendar/customers",{name:newName,phone:newPhone});setCustomers(previous=>[c,...previous.filter(item=>item.id!==c.id)]);chooseCustomer(c);setNewName("");setNewPhone("");});}}><h3>Alta básica de cliente</h3><label className="field"><span>Nombre</span><input value={newName} onChange={e=>setNewName(e.target.value)} required minLength={2}/></label><label className="field"><span>Teléfono</span><input value={newPhone} onChange={e=>setNewPhone(e.target.value)}/></label><button className="button" disabled={busy}>Crear cliente</button></form>}</section></Modal>}

 {!own&&<details className="panel"><summary>Horarios ocupados</summary><p>La disponibilidad no revela datos de citas fuera de tu alcance.</p>{occupied.map((a,i)=><p key={i}>Espacio {a.space}: {localTime(a.startsAt,prefs.timezone).slice(11)}–{localTime(a.endsAt,prefs.timezone).slice(11)} · Ocupado</p>)}</details>}</div>;

}
