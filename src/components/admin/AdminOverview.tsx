"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Activity, Building2, CalendarClock, LifeBuoy, ShieldCheck, TriangleAlert } from "lucide-react";
import { fetchJson } from "@/lib/client";
import { LoadingState } from "@/components/LoadingState";

type Overview = {
  metrics: { businesses: number; active: number; suspended: number; expiring: number; unresolvedErrors: number; activeSupport: number };
  recentBusinesses: Array<{ id: string; name: string; status: string; createdAt: string; subscription: null | { status: string; plan: { name: string; code: string } } }>;
  recentActivity: Array<{ id: string; action: string; summary: string; createdAt: string; platformAdmin: { name: string }; business: null | { name: string } }>;
};

const statusName: Record<string, string> = { ACTIVE: "Activo", SUSPENDED: "Suspendido", CANCELLED: "Cancelado" };

export function AdminOverview() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { fetchJson<Overview>("/api/admin/overview").then(setData).catch((caught) => setError(caught.message)); }, []);
  if (!data) return error ? <div className="alert danger">{error}</div> : <LoadingState label="Cargando control central…"/>;
  const metrics = [
    { label: "Negocios registrados", value: data.metrics.businesses, icon: Building2, tone: "green" },
    { label: "Negocios activos", value: data.metrics.active, icon: ShieldCheck, tone: "blue" },
    { label: "Suspendidos", value: data.metrics.suspended, icon: TriangleAlert, tone: "red" },
    { label: "Vencen en 30 días", value: data.metrics.expiring, icon: CalendarClock, tone: "yellow" },
    { label: "Errores pendientes", value: data.metrics.unresolvedErrors, icon: TriangleAlert, tone: "red" },
    { label: "Soportes activos", value: data.metrics.activeSupport, icon: LifeBuoy, tone: "blue" },
  ];
  return <>
    <header className="admin-page-header"><div><span className="eyebrow">Plataforma</span><h1>Panel del administrador principal</h1><p>Supervisión central de negocios, suscripciones, soporte y seguridad.</p></div><Link className="button primary" href="/admin/negocios"><Building2 size={17}/>Gestionar negocios</Link></header>
    <section className="admin-metrics">{metrics.map((metric) => <article key={metric.label} className={`admin-metric ${metric.tone}`}><span><metric.icon size={20}/></span><div><small>{metric.label}</small><strong>{metric.value}</strong></div></article>)}</section>
    <section className="admin-grid"><article className="panel"><div className="panel-heading"><div><span className="eyebrow">Altas recientes</span><h2>Últimos negocios</h2></div><Building2 size={20}/></div><div className="admin-compact-list">{data.recentBusinesses.map((business) => <Link href={`/admin/negocios/${business.id}`} key={business.id}><span className="business-initial">{business.name.slice(0, 1).toUpperCase()}</span><div><strong>{business.name}</strong><small>{business.subscription?.plan.name ?? "Sin plan"} · {new Date(business.createdAt).toLocaleDateString("es-CO")}</small></div><span className={`status-pill ${business.status.toLowerCase()}`}>{statusName[business.status] ?? business.status}</span></Link>)}</div></article><article className="panel"><div className="panel-heading"><div><span className="eyebrow">Trazabilidad</span><h2>Actividad administrativa</h2></div><Activity size={20}/></div><div className="admin-timeline">{data.recentActivity.map((log) => <div key={log.id}><span></span><div><strong>{log.summary}</strong><small>{log.platformAdmin.name}{log.business ? ` · ${log.business.name}` : ""}</small></div><time>{new Date(log.createdAt).toLocaleString("es-CO", { dateStyle: "short", timeStyle: "short" })}</time></div>)}</div><Link className="text-link" href="/admin/actividad">Ver historial completo →</Link></article></section>
  </>;
}
