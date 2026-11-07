"use client";

import { useEffect, useState } from "react";
import { Banknote, FlaskConical, ReceiptText, ShoppingBag, TrendingUp, WalletCards } from "lucide-react";
import { fetchJson } from "@/lib/client";
import { formatMoney } from "@/lib/money";
import { LoadingState } from "./LoadingState";
import { PageHeader } from "./PageHeader";

type ReportData = {
  incomeByType: { type: string; income: number }[];
  business: { name: string; currency: string };
  metrics: { income: number; productCosts: number; inputCosts: number; expenses: number; estimatedProfit: number; monthTransactions: number };
  topProducts: { id: string; name: string; quantity: number; revenue: number }[];
  slowMoving: { id: string; name: string; sku: string; stock: number; sold: number }[];
};

export function Reports() {
  const [data, setData] = useState<ReportData | null>(null); const [error, setError] = useState("");
  useEffect(() => { fetchJson<ReportData>("/api/dashboard?historical=true").then(setData).catch((caught) => setError(caught instanceof Error ? caught.message : "Error al cargar")); }, []);
  if (error) return <div className="alert danger">{error}</div>;
  if (!data) return <LoadingState label="Calculando reportes…"/>;
  const money = (value: number) => formatMoney(value, data.business.currency);
  const rows = [
    { label: "Ventas registradas", value: data.metrics.income, icon: Banknote, positive: true },
    { label: "Costo de productos", value: data.metrics.productCosts, icon: ShoppingBag },
    { label: "Costo de insumos consumidos", value: data.metrics.inputCosts, icon: FlaskConical },
    { label: "Gastos operativos", value: data.metrics.expenses, icon: WalletCards },
  ];
  return <>
    <PageHeader eyebrow="Análisis" title="Reportes" description="Ventas registradas del mes, incluidas las pendientes de pago. Consulta Cierre de caja para ver cobros reales."/>
    <section className="panel bank-category-balance"><h2>Ventas del mes por categoría · incluye históricos</h2><div className="summary-strip">{data.incomeByType.map((row) => <div key={row.type}>{row.type === "PRODUCT" ? "Productos" : row.type === "SERVICE" ? "Servicios" : "Sin clasificación"}: <strong>{money(row.income)}</strong></div>)}<div>Consolidado: <strong>{money(data.metrics.income)}</strong></div></div></section><section className="report-layout">
      <article className="panel balance-panel"><div className="panel-heading"><div><span className="eyebrow">Balance mensual</span><h2>Estado de resultados estimado</h2></div><ReceiptText size={20}/></div><div className="balance-rows">{rows.map((row) => <div key={row.label}><span><row.icon size={17}/>{row.label}</span><strong className={row.positive ? "positive" : "negative"}>{row.positive ? "+" : "−"}{money(row.value)}</strong></div>)}<div className="balance-result"><span><TrendingUp size={19}/>Utilidad aproximada</span><strong>{money(data.metrics.estimatedProfit)}</strong></div></div><p className="report-note">La utilidad descuenta costo histórico de productos, consumo real de insumos y gastos activos del mes. No sustituye un estado contable ni contempla impuestos por pagar.</p></article>
      <article className="panel"><div className="panel-heading"><div><span className="eyebrow">Ventas</span><h2>Productos más vendidos</h2></div><strong>{data.metrics.monthTransactions} ventas este mes</strong></div>{data.topProducts.length ? <div className="rank-list">{data.topProducts.map((item, index) => <div key={item.id}><span>{index + 1}</span><div><strong>{item.name}</strong><small>{item.quantity} unidades</small></div><b>{money(item.revenue)}</b></div>)}</div> : <p className="muted">Todavía no hay ventas para analizar.</p>}</article>
      <article className="panel"><div className="panel-heading"><div><span className="eyebrow">Rotación</span><h2>Productos menos vendidos</h2></div></div>{data.slowMoving.length ? <div className="compact-list">{data.slowMoving.map((item) => <div key={item.id}><span className="item-icon neutral"><ShoppingBag size={16}/></span><div><strong>{item.name}</strong><small>{item.sku} · {item.sold} vendidos</small></div><b className="stock-badge">Stock {item.stock}</b></div>)}</div> : <p className="muted">No hay productos con existencias para analizar.</p>}</article>
    </section>
  </>;
}
