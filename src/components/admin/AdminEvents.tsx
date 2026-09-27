"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, RefreshCw, TriangleAlert } from "lucide-react";
import { fetchJson } from "@/lib/client";
import { LoadingState } from "@/components/LoadingState";

type Event = { id: string; level: string; source: string; code: string | null; message: string; resolvedAt: string | null; createdAt: string; business: null | { id: string; name: string }; resolvedBy: null | { name: string } };
export function AdminEvents() {
  const [events,setEvents]=useState<Event[]>([]); const [loading,setLoading]=useState(true); const [error,setError]=useState(""); const [unresolved,setUnresolved]=useState(true);
  const load=useCallback(()=>{setLoading(true);fetchJson<Event[]>(`/api/admin/events?unresolved=${unresolved}`).then(setEvents).catch((caught)=>setError(caught.message)).finally(()=>setLoading(false));},[unresolved]);
  useEffect(load,[load]);
  async function resolve(id:string){try{await fetchJson(`/api/admin/events/${id}`,{method:"PATCH"});load();}catch(caught){setError(caught instanceof Error?caught.message:"No fue posible resolver el evento.");}}
  return <><header className="admin-page-header"><div><span className="eyebrow">Observabilidad</span><h1>Eventos y posibles errores</h1><p>Errores inesperados capturados por la API y asociados al negocio cuando la sesión permite identificarlo.</p></div><button className="button secondary" onClick={load}><RefreshCw size={16}/>Actualizar</button></header><section className="toolbar"><label className="check-row"><input type="checkbox" checked={unresolved} onChange={(event)=>setUnresolved(event.target.checked)}/>Mostrar solo pendientes</label></section>{error&&<div className="alert danger">{error}</div>}{loading?<LoadingState label="Consultando eventos…"/>:<section className="panel admin-events-panel">{events.length?<div className="admin-event-list">{events.map((event)=><article key={event.id}><span className={`event-level ${event.level.toLowerCase()}`}>{event.level}</span><div><strong>{event.message}</strong><small>{event.business?<Link href={`/admin/negocios/${event.business.id}`}>{event.business.name}</Link>:"Plataforma"} · {event.source}{event.code?` · ${event.code}`:""} · {new Date(event.createdAt).toLocaleString("es-CO")}</small></div>{event.resolvedAt?<span className="status-pill active"><CheckCircle2 size={13}/>Resuelto</span>:<button className="button secondary small" onClick={()=>resolve(event.id)}>Marcar resuelto</button>}</article>)}</div>:<div className="admin-empty-events"><TriangleAlert size={32}/><strong>No hay eventos con este filtro</strong><p>Los errores inesperados aparecerán aquí sin exponer detalles sensibles a los usuarios.</p></div>}</section>}</>;
}
