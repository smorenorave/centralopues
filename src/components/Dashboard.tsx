"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AlertTriangle, ArrowRight, Banknote, Boxes, CalendarDays, FlaskConical, PackageOpen, Plus, ReceiptText, ShoppingBag, TrendingDown, TrendingUp, UsersRound, WalletCards } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatMoney } from "@/lib/money";
import { LoadingState } from "./LoadingState";
import { useBusinessPreferences } from "./BusinessPreferences";
import { PageHeader } from "./PageHeader";

type DashboardData = {
  business: { name: string; currency: string };
  metrics: { today: number; week: number; month: number; year: number; todayTransactions: number; monthTransactions: number; customers: number; products: number; inputs: number; inventoryUnits: number; inventoryValue: number; income: number; productCosts: number; inputCosts: number; expenses: number; estimatedProfit: number };
  monthly: { month: string; sales: number; transactions: number }[];
  lowStock: { id: string; name: string; sku: string; stock: number; minStock: number }[];
  lowInputs: { id: string; name: string; sku: string; stock: number; minStock: number; unit: string }[];
  topProducts: { id: string; name: string; quantity: number; revenue: number }[];
  slowMoving: { id: string; name: string; sku: string; stock: number; sold: number }[];
  frequentCustomers: { id: string; name: string; count: number; total: number }[];
};

export function Dashboard() {
  const { businessMode, appointmentsEnabled } = useBusinessPreferences();
  const [data, setData] = useState<DashboardData | null>(null); const [error, setError] = useState("");
  useEffect(() => { fetch("/api/dashboard").then(async (response) => { const body = await response.json(); if (!response.ok) throw new Error(body.error); return body; }).then(setData).catch((caught) => setError(caught.message)); }, []);
  if (error) return <div className="alert danger">{error}</div>;
  if (!data) return <LoadingState label="Preparando tu centro de operaciones…"/>;
  const money = (value: number) => formatMoney(value, data.business.currency);
  return <>
    <PageHeader eyebrow="Resumen de hoy" title={`Hola, ${data.business.name}`} description="Ventas y pendientes de hoy." actions={<>{appointmentsEnabled && businessMode !== "PRODUCTS" && <Link href="/citas" className="button secondary"><CalendarDays size={18}/>Agendar cita</Link>}<Link href="/ventas/nueva" className="button primary"><Plus size={18}/>Registrar venta</Link></>}/>
    <section className="metric-grid">
      <article className="metric-card hero"><span className="metric-icon"><Banknote size={20}/></span><div><small>Ventas de hoy</small><strong>{money(data.metrics.today)}</strong><p>{data.metrics.todayTransactions} transacciones</p></div></article>
      <article className="metric-card"><span className="metric-icon coral"><CalendarDays size={20}/></span><div><small>Ventas registradas del mes</small><strong>{money(data.metrics.income)}</strong><p>{data.metrics.monthTransactions} transacciones</p></div></article>
      <article className="metric-card products-only"><span className="metric-icon gold"><Boxes size={20}/></span><div><small>Valor del inventario</small><strong>{money(data.metrics.inventoryValue)}</strong><p>{data.metrics.inventoryUnits} unidades</p></div></article>
      <article className={`metric-card ${data.metrics.estimatedProfit < 0 ? "negative-card" : ""}`}><span className="metric-icon blue"><TrendingUp size={20}/></span><div><small>Utilidad estimada</small><strong>{money(data.metrics.estimatedProfit)}</strong><p>Ventas menos costos y gastos</p></div></article>
    </section>
    <section className="finance-strip">
      <div><Banknote size={17}/><span><small>Ventas registradas</small><strong>{money(data.metrics.income)}</strong></span></div>
      <div><ShoppingBag size={17}/><span><small>Costo de productos</small><strong>-{money(data.metrics.productCosts)}</strong></span></div>
      <div className="products-only"><FlaskConical size={17}/><span><small>Costo de insumos</small><strong>-{money(data.metrics.inputCosts)}</strong></span></div>
      <div><WalletCards size={17}/><span><small>Gastos operativos</small><strong>-{money(data.metrics.expenses)}</strong></span></div>
    </section>
    <section className="dashboard-grid">
      <article className="panel chart-panel">
        <div className="panel-heading"><div><span className="eyebrow">Tendencia anual</span><h2>Crecimiento de ventas</h2></div><span className="trend-chip"><TrendingUp size={15}/>{money(data.metrics.year)}</span></div>
        <div className="chart-wrap"><ResponsiveContainer width="100%" height="100%"><BarChart data={data.monthly} margin={{ top: 12, right: 4, left: -18, bottom: 0 }}><CartesianGrid vertical={false} stroke="#e5e9e6"/><XAxis dataKey="month" axisLine={false} tickLine={false} fontSize={12}/><YAxis axisLine={false} tickLine={false} fontSize={11} tickFormatter={(value) => `${Math.round(value / 1000)}k`}/><Tooltip formatter={(value) => money(Number(value))} cursor={{ fill: "#f2f5f3" }} contentStyle={{ borderRadius: 12, border: "1px solid #dce3df" }}/><Bar dataKey="sales" name="Ventas" fill="var(--brand)" radius={[6, 6, 0, 0]} maxBarSize={32}/></BarChart></ResponsiveContainer></div>
      </article>
      <article className="panel attention-panel products-only">
        <div className="panel-heading"><div><span className="eyebrow warning">Atención</span><h2>Stock por reponer</h2></div><Link href="/inventario">Ver todo <ArrowRight size={15}/></Link></div>
        {data.lowStock.length ? <div className="compact-list">{data.lowStock.map((item) => <div key={item.id}><span className="item-icon warning"><AlertTriangle size={17}/></span><div><strong>{item.name}</strong><small>{item.sku} · mínimo {item.minStock}</small></div><b className="stock-badge danger">{item.stock}</b></div>)}</div> : <div className="mini-empty"><PackageOpen size={28}/><p>El inventario está por encima del mínimo.</p></div>}
      </article>
      <article className="panel attention-panel products-only">
        <div className="panel-heading"><div><span className="eyebrow warning">Insumos</span><h2>Próximos a agotarse</h2></div><Link href="/insumos">Ver todo <ArrowRight size={15}/></Link></div>
        {data.lowInputs.length ? <div className="compact-list">{data.lowInputs.map((item) => <div key={item.id}><span className="item-icon warning"><FlaskConical size={17}/></span><div><strong>{item.name}</strong><small>{item.sku} · mínimo {item.minStock} {item.unit}</small></div><b className="stock-badge danger">{item.stock}</b></div>)}</div> : <div className="mini-empty"><FlaskConical size={28}/><p>Los insumos están por encima del mínimo.</p></div>}
      </article>
      <article className="panel">
        <div className="panel-heading"><div><span className="eyebrow">Demanda</span><h2>Más vendidos</h2></div><ShoppingBag size={20}/></div>
        {data.topProducts.length ? <div className="rank-list">{data.topProducts.map((item, index) => <div key={item.id}><span>{index + 1}</span><div><strong>{item.name}</strong><small>{item.quantity} unidades</small></div><b>{money(item.revenue)}</b></div>)}</div> : <div className="mini-empty"><ReceiptText size={28}/><p>Registra ventas para descubrir tus productos estrella.</p></div>}
      </article>
      <article className="panel">
        <div className="panel-heading"><div><span className="eyebrow">Control</span><h2>Resumen operativo</h2></div><TrendingDown size={20}/></div>
        <div className="rank-list"><div><span><UsersRound size={14}/></span><div><strong>Clientes activos</strong><small>Base propia del negocio</small></div><b>{data.metrics.customers}</b></div><div><span><Boxes size={14}/></span><div><strong>{businessMode === "PRODUCTS" ? "Productos" : businessMode === "SERVICES" ? "Servicios" : "Productos y servicios"}</strong><small>Catálogo vendible</small></div><b>{data.metrics.products}</b></div><div className="products-only"><span><FlaskConical size={14}/></span><div><strong>Insumos</strong><small>Materiales controlados</small></div><b>{data.metrics.inputs}</b></div></div>
      </article>
      <article className="panel products-only">
        <div className="panel-heading"><div><span className="eyebrow">Oportunidad</span><h2>Baja rotación</h2></div><Link href="/inventario">Gestionar <ArrowRight size={15}/></Link></div>
        {data.slowMoving.length ? <div className="compact-list">{data.slowMoving.map((item) => <div key={item.id}><span className="item-icon neutral"><Boxes size={17}/></span><div><strong>{item.name}</strong><small>{item.sold ? `${item.sold} vendidos este año` : "Sin ventas este año"}</small></div><b className="stock-badge">Stock {item.stock}</b></div>)}</div> : <div className="mini-empty"><PackageOpen size={28}/><p>No hay productos disponibles para analizar.</p></div>}
      </article>
      <article className="panel">
        <div className="panel-heading"><div><span className="eyebrow">Relaciones</span><h2>Clientes frecuentes</h2></div><Link href="/clientes">Ver clientes <ArrowRight size={15}/></Link></div>
        {data.frequentCustomers.length ? <div className="rank-list">{data.frequentCustomers.map((item, index) => <div key={item.id}><span>{index + 1}</span><div><strong>{item.name}</strong><small>{item.count} compras</small></div><b>{money(item.total)}</b></div>)}</div> : <div className="mini-empty"><UsersRound size={28}/><p>Asocia clientes a tus ventas para ver su frecuencia.</p></div>}
      </article>
    </section>
  </>;
}
