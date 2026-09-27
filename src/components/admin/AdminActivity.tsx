"use client";

import { useEffect, useMemo, useState } from "react";
import { Activity, Search, ShieldCheck } from "lucide-react";
import { fetchJson } from "@/lib/client";
import { LoadingState } from "@/components/LoadingState";

type Log = { id: string; action: string; entity: string; summary: string; createdAt: string; platformAdmin: { name: string; email: string }; business: null | { id: string; name: string } };
export function AdminActivity() {
  const [logs,setLogs]=useState<Log[]>([]); const [loading,setLoading]=useState(true); const [error,setError]=useState(""); const [search,setSearch]=useState("");
  useEffect(()=>{fetchJson<Log[]>("/api/admin/activity").then(setLogs).catch((caught)=>setError(caught.message)).finally(()=>setLoading(false));},[]);
  const shown=useMemo(()=>logs.filter((log)=>`${log.summary} ${log.platformAdmin.name} ${log.business?.name??""}`.toLowerCase().includes(search.toLowerCase())),[logs,search]);
  if(loading)return <LoadingState label="Cargando auditoría global…"/>;
  return <><header className="admin-page-header"><div><span className="eyebrow">Trazabilidad</span><h1>Auditoría administrativa</h1><p>Quién realizó cada acción global, sobre qué negocio y en qué momento.</p></div><ShieldCheck size={28}/></header>{error&&<div className="alert danger">{error}</div>}<section className="toolbar"><label className="search-box"><Search size={18}/><input value={search} onChange={(event)=>setSearch(event.target.value)} placeholder="Buscar administrador, negocio o acción…"/></label></section><div className="activity-list admin-audit-list">{shown.map((log)=><article key={log.id}><span className="activity-icon"><Activity size={17}/></span><div><p>{log.summary}</p><span>{log.platformAdmin.name} · {log.business?.name??"Plataforma"} · {log.entity}</span></div><time>{new Date(log.createdAt).toLocaleString("es-CO",{dateStyle:"medium",timeStyle:"short"})}</time></article>)}</div></>;
}
