"use client";
import { useEffect, useState, type RefObject } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { localTime } from '@/lib/appointment-rules';

export function AppointmentDateTimePicker({value,onChange,timezone,timeRef}:{value:string;onChange:(value:string)=>void;timezone:string;timeRef:RefObject<HTMLInputElement|null>}) {
 const selectedDay=value.slice(0,10),selectedMonth=value.slice(0,7);
 const [month,setMonth]=useState(selectedMonth);
 useEffect(()=>setMonth(selectedMonth),[selectedMonth]);
 const first=new Date(`${month}-01T12:00:00Z`);
 const offset=(first.getUTCDay()+6)%7;
 const count=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate();
 const title=new Intl.DateTimeFormat('es-ES',{month:'long',year:'numeric',timeZone:'UTC'}).format(first);
 const today=localTime(new Date(),timezone).slice(0,10);
 const shift=(n:number)=>setMonth(new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+n,1,12)).toISOString().slice(0,7));
 const pickDay=(day:string)=>onChange(`${day}T${value.slice(11)||'09:00'}`);
 return <section className="booking-datetime span-2" aria-label="Seleccionar fecha y hora">
  <div className="booking-calendar">
   <div className="booking-calendar-heading"><button type="button" className="button secondary" aria-label="Mes anterior" onClick={()=>shift(-1)}><ChevronLeft size={20}/></button><h3 aria-live="polite">{title}</h3><button type="button" className="button secondary" aria-label="Mes siguiente" onClick={()=>shift(1)}><ChevronRight size={20}/></button></div>
   <div className="booking-calendar-days">{['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'].map(d=><span className="booking-weekday" key={d}>{d}</span>)}{Array.from({length:offset},(_,i)=><span key={`blank-${i}`}/>)}{Array.from({length:count},(_,i)=>{const day=`${month}-${String(i+1).padStart(2,'0')}`;return <button type="button" key={day} className={`${day===selectedDay?'selected':''} ${day===today?'today':''}`} aria-pressed={day===selectedDay} aria-current={day===today?'date':undefined} aria-label={new Intl.DateTimeFormat('es-ES',{dateStyle:'full',timeZone:'UTC'}).format(new Date(`${day}T12:00:00Z`))} onClick={()=>pickDay(day)}>{i+1}</button>;})}</div>
   <button type="button" className="button secondary" onClick={()=>{setMonth(today.slice(0,7));pickDay(today);}}>Hoy</button>
  </div>
  <div className="booking-clock"><h3>Hora de la cita</h3><p className="muted">{timezone} · formato de 24 horas</p><label className="field"><span>Hora exacta</span><input ref={timeRef} required type="time" step="60" value={value.slice(11)} onChange={e=>{if(e.target.value)onChange(`${selectedDay}T${e.target.value}`);}}/></label><p>Elige una hora o escribe la que prefieras.</p><div className="booking-time-options" aria-label="Horas de acceso rápido">{Array.from({length:26},(_,i)=>`${String(8+Math.floor(i/2)).padStart(2,'0')}:${i%2?'30':'00'}`).map(time=><button type="button" key={time} aria-pressed={time===value.slice(11)} className={time===value.slice(11)?'selected':''} onClick={()=>onChange(`${selectedDay}T${time}`)}>{time}</button>)}</div><small>La disponibilidad se comprueba con los servicios y el espacio seleccionados.</small></div>
  <p className="booking-datetime-summary" aria-live="polite">Fecha seleccionada: <strong>{selectedDay.split('-').reverse().join('/')} · {value.slice(11)}</strong></p>
 </section>;
}
