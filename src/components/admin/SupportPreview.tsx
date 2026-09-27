"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Activity, ArrowLeft, Boxes, Building2, CircleDollarSign, Clock3, Eye, LogOut, ShoppingCart, TriangleAlert, Users } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { fetchJson } from "@/lib/client";
import { LoadingState } from "@/components/LoadingState";
import { formatMoney } from "@/lib/money";

type Preview = { support: { id: string; reason: string; expiresAt: string }; business: { id: string; name: string; phone: string | null; address: string | null; currency: string; timezone: string; status: string }; metrics: { salesCount: number; revenue: number; expenses: number; products: number; customers: number; suppliers: number; lowStock: number }; lowStock: Array<{ id: string; name: string; sku: string; type: string; stock: number; minStock: number }>; recentSales: Array<{ id: string; number: string; total: number; status: string; soldAt: string; customer: null | { name: string } }>; recentActivity: Array<{ id: string; summary: string; createdAt: string; user: null | { name: string } }> };

export function SupportPreview({ supportId, businessId }: { supportId: string; businessId: string }) {
  const [data, setData] = useState<Preview | null>(null); const [error, setError] = useState(""); const [ending, setEnding] = useState(false);
  useEffect(() => { fetchJson<Preview>(`/api/admin/support-sessions/${supportId}/preview`).then(setData).catch((caught) => setError(caught.message)); }, [supportId]);
  async function end() { setEnding(true); try { await fetchJson(`/api/admin/support-sessions/${supportId}`, { method: "PATCH" }); window.location.href = `/admin/negocios/${businessId}`; } catch (caught) { setError(caught instanceof Error ? caught.message : "No fue posible cerrar el acceso."); setEnding(false); } }
  if (!data) return error ? <><Link href={`/admin/negocios/${businessId}`} className="admin-back"><ArrowLeft size={16}/>Volver al negocio</Link><div className="alert danger">{error}</div></> : <LoadingState label="Abriendo vista segura del negocio…"/>;
  const money = (value: number) => formatMoney(value, data.business.currency);
  const metrics: Array<{ label: string; value: string | number; Icon: LucideIcon }> = [
    { label: "Ventas del mes", value: data.metrics.salesCount, Icon: ShoppingCart },
    { label: "Ingresos", value: money(data.metrics.revenue), Icon: CircleDollarSign },
    { label: "Gastos", value: money(data.metrics.expenses), Icon: CircleDollarSign },
    { label: "Productos activos", value: data.metrics.products, Icon: Boxes },
    { label: "Clientes", value: data.metrics.customers, Icon: Users },
    { label: "Stock bajo", value: data.metrics.lowStock, Icon: TriangleAlert },
  ];
  return <>
    <div className="support-access-banner"><span><Eye size={19}/></span><div><strong>Vista de soporte · solo lectura</strong><small>Motivo: {data.support.reason}. Expira a las {new Date(data.support.expiresAt).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" })}.</small></div><button className="button secondary small" onClick={end} disabled={ending}><LogOut size={15}/>{ending ? "Cerrando…" : "Finalizar acceso"}</button></div>
    <Link href={`/admin/negocios/${businessId}`} className="admin-back"><ArrowLeft size={16}/>Volver al expediente</Link>
    <header className="admin-page-header support-preview-header"><div><span className="eyebrow">Así se ve la operación</span><h1>{data.business.name}</h1><p>{data.business.phone ?? "Sin teléfono"} · {data.business.address ?? "Sin dirección"} · {data.business.timezone}</p></div><span className={`status-pill ${data.business.status.toLowerCase()}`}>{data.business.status}</span></header>
    <section className="admin-metrics support-metrics">{metrics.map(({ label, value, Icon }) => <article className="admin-metric green" key={label}><span><Icon size={20}/></span><div><small>{label}</small><strong>{value}</strong></div></article>)}</section>
    <section className="admin-grid"><article className="panel"><div className="panel-heading"><div><span className="eyebrow">Diagnóstico rápido</span><h2>Referencias con stock bajo</h2></div><TriangleAlert size={20}/></div>{data.lowStock.length ? <div className="support-list">{data.lowStock.map((product) => <div key={product.id}><span className="business-initial"><Boxes size={15}/></span><div><strong>{product.name}</strong><small>{product.sku} · {product.type}</small></div><b>{product.stock} / mín. {product.minStock}</b></div>)}</div> : <p className="admin-empty-copy">No hay alertas de stock.</p>}</article><article className="panel"><div className="panel-heading"><div><span className="eyebrow">Operación</span><h2>Ventas recientes</h2></div><ShoppingCart size={20}/></div>{data.recentSales.length ? <div className="support-list">{data.recentSales.map((sale) => <div key={sale.id}><span className="business-initial"><ShoppingCart size={15}/></span><div><strong>{sale.number}</strong><small>{sale.customer?.name ?? "Cliente mostrador"} · {new Date(sale.soldAt).toLocaleString("es-CO")}</small></div><b>{money(sale.total)}</b></div>)}</div> : <p className="admin-empty-copy">Aún no hay ventas.</p>}</article></section>
    <section className="panel"><div className="panel-heading"><div><span className="eyebrow">Trazabilidad del negocio</span><h2>Actividad reciente</h2></div><Activity size={20}/></div><div className="admin-timeline">{data.recentActivity.map((log) => <div key={log.id}><span></span><div><strong>{log.summary}</strong><small>{log.user?.name ?? "Sistema"}</small></div><time><Clock3 size={12}/>{new Date(log.createdAt).toLocaleString("es-CO", { dateStyle: "short", timeStyle: "short" })}</time></div>)}</div></section>
    <div className="support-readonly-note"><Building2 size={17}/><p>Esta vista no puede crear ventas ni modificar datos. Para ayudar con una configuración, vuelve al expediente: allí cada cambio exige permisos globales y queda en la auditoría.</p></div>
  </>;
}
