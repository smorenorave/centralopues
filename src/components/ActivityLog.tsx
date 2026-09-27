"use client";

import { useEffect, useMemo, useState } from "react";
import { Activity, Archive, Boxes, CircleDollarSign, Edit3, Filter, PackagePlus, Plus, RotateCcw, Search, UserRound } from "lucide-react";
import { fetchJson } from "@/lib/client";
import { EmptyState } from "./EmptyState";
import { LoadingState } from "./LoadingState";
import { PageHeader } from "./PageHeader";

type Log={id:string;action:string;entity:string;entityId:string;summary:string;createdAt:string;user:{name:string}|null};
const icons:Record<string,typeof Activity>={CREATE:Plus,UPDATE:Edit3,ARCHIVE:Archive,VOID:RotateCcw,STOCK_CHANGE:PackagePlus};
const entityNames:Record<string,string>={SALE:"Venta",PRODUCT:"Inventario",CUSTOMER:"Cliente",SUPPLIER:"Proveedor"};

export function ActivityLog(){
  const [logs,setLogs]=useState<Log[]>([]);const [loading,setLoading]=useState(true);const [error,setError]=useState("");const [search,setSearch]=useState("");const [entity,setEntity]=useState("ALL");
  useEffect(()=>{fetchJson<Log[]>("/api/activity").then(setLogs).catch(caught=>setError(caught.message)).finally(()=>setLoading(false));},[]);
  const shown=useMemo(()=>logs.filter(log=>(entity==="ALL"||log.entity===entity)&&`${log.summary} ${log.user?.name??""}`.toLowerCase().includes(search.toLowerCase())),[logs,search,entity]);
  if(loading)return <LoadingState label="Reconstruyendo la actividad…"/>;
  return <><PageHeader eyebrow="Trazabilidad" title="Actividad del negocio" description="Consulta quién hizo cada cambio importante y cuándo ocurrió."/>{error&&<div className="alert danger">{error}</div>}<section className="toolbar"><label className="search-box"><Search size={18}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Buscar en la actividad…"/></label><label className="compact-select"><Filter size={17}/><select value={entity} onChange={e=>setEntity(e.target.value)}><option value="ALL">Todos los módulos</option><option value="SALE">Ventas</option><option value="PRODUCT">Inventario</option><option value="CUSTOMER">Clientes</option><option value="SUPPLIER">Proveedores</option></select></label></section>{shown.length?<div className="activity-list">{shown.map(log=>{const Icon=icons[log.action]??Activity;const EntityIcon=log.entity==="SALE"?CircleDollarSign:log.entity==="PRODUCT"?Boxes:log.entity==="CUSTOMER"?UserRound:Activity;return <article key={log.id}><span className={`activity-icon action-${log.action.toLowerCase()}`}><Icon size={17}/></span><div><p>{log.summary}</p><span><EntityIcon size={13}/>{entityNames[log.entity]??log.entity} · {log.user?.name??"Sistema"}</span></div><time dateTime={log.createdAt}>{new Date(log.createdAt).toLocaleString("es-CO",{dateStyle:"medium",timeStyle:"short"})}</time></article>;})}</div>:<EmptyState icon={Activity} title="No hay actividad para mostrar" description="Las ventas, modificaciones y cambios de stock aparecerán aquí."/>}</>;
}
