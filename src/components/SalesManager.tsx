"use client";
import { AccessControl } from "./AccessControl";

import { paymentSummary } from "@/lib/payment-summary";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Ban, Eye, Plus, ReceiptText, Search, ShoppingCart } from "lucide-react";
import { fetchJson, jsonRequest } from "@/lib/client";
import { useBusinessMoney } from "./useBusinessMoney";
import { EmptyState } from "./EmptyState";
import { LoadingState } from "./LoadingState";
import { Modal } from "./Modal";
import { PageHeader } from "./PageHeader";
import { SalePaymentForm } from "./SalePaymentForm";
import { useBusinessPreferences } from "./BusinessPreferences";

export type Sale = { appointment?:{id:string;startsAt:string}|null; payments?: { amount: number | string; reference: string | null; paidAt: string }[]; id: string; number: string; status: string; paymentMethod: string; subtotal: number; discount: number; total: number; cashReceived: number | null; changeDue: number | null; notes: string | null; soldAt: string; customer: { id: string; name: string; phone: string | null } | null; user: { name: string }; items: { id: string; productName: string; sku: string; quantity: number; unitPrice: number; discount: number; lineTotal: number; inputConsumptions: { id: string; inputName: string; sku: string; quantity: number; unitCost: number; totalCost: number }[] }[] };
const paymentLabels: Record<string,string> = { CASH: "Efectivo", TRANSFER: "Transferencia", CARD: "Tarjeta", CREDIT: "Crédito", OTHER: "Otro" };

export function SalesManager() {
  const formatMoney = useBusinessMoney();
  const preferences = useBusinessPreferences();
  const [sales, setSales] = useState<Sale[]>([]); const [loading, setLoading] = useState(true); const [search, setSearch] = useState(""); const [status, setStatus] = useState("ALL"); const [selected, setSelected] = useState<Sale | null>(null); const [message, setMessage] = useState(""); const [messageTone, setMessageTone] = useState<"success" | "danger">("danger");
  const [voidTarget, setVoidTarget] = useState<Sale | null>(null); const [voidReason, setVoidReason] = useState(""); const [voiding, setVoiding] = useState(false);
  const load = useCallback(async () => { setLoading(true); try { setSales(await fetchJson<Sale[]>("/api/sales")); } catch (error) { setMessage(error instanceof Error ? error.message : "Error al cargar ventas"); } finally { setLoading(false); } }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(()=>{const id=new URLSearchParams(window.location.search).get("saleId");if(id&&sales.length){const sale=sales.find(s=>s.id===id);if(sale){setSelected(sale);window.history.replaceState({},"","/ventas");}}},[sales]);
  const shown = useMemo(() => sales.filter((sale) => `${sale.number} ${sale.customer?.name ?? ""}`.toLowerCase().includes(search.toLowerCase()) && (status === "ALL" || sale.status === status)), [sales, search, status]);
  const completed = sales.filter((sale) => sale.status === "COMPLETED");
  function requestVoid(sale: Sale) { setSelected(null); setVoidTarget(sale); setVoidReason(""); setMessage(""); }
  function closeVoidModal() { if (voiding) return; setVoidTarget(null); setVoidReason(""); }
  async function voidSale() {
    if (!voidTarget || voidReason.trim().length < 3) { setMessageTone("danger"); setMessage("Escribe un motivo de al menos 3 caracteres."); return; }
    setVoiding(true); setMessage("");
    try {
      const number = voidTarget.number;
      await fetchJson(`/api/sales/${voidTarget.id}`, jsonRequest("PATCH", { action: "VOID", reason: voidReason.trim() }));
      setVoidTarget(null); setVoidReason(""); await load();
      setMessageTone("success"); setMessage(`La venta ${number} fue anulada correctamente.`);
    } catch (error) { setMessageTone("danger"); setMessage(error instanceof Error ? error.message : "No se pudo anular"); }
    finally { setVoiding(false); }
  }
  if (loading) return <LoadingState label="Cargando ventas…"/>;
  return <>
    <PageHeader eyebrow="Ventas" title="Historial de ventas" description="Operaciones, pagos y saldos." actions={<AccessControl permission="sales.create"><Link href="/ventas/nueva" className="button primary"><Plus size={18}/>Nueva venta</Link></AccessControl>}/>
    {message && <div className={`alert ${messageTone}`}>{message}</div>}
    <section className="summary-strip"><div><ShoppingCart size={20}/><span><strong>{completed.length}</strong> ventas vigentes</span></div><div><ReceiptText size={20}/><span><strong>{formatMoney(completed.reduce((sum, sale) => sum + sale.total, 0))}</strong> valor de las operaciones</span></div><div><span><strong>{formatMoney(completed.reduce((n,s)=>n+paymentSummary(s).paid,0))}</strong> cobrado (pagos y abonos)</span></div><div><span><strong>{formatMoney(completed.reduce((n,s)=>n+paymentSummary(s).balance,0))}</strong> pendiente por cobrar</span></div><div><Ban size={20}/><span><strong>{sales.length - completed.length}</strong> anuladas</span></div></section>
    <section className="toolbar"><label className="search-box"><Search size={18}/><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por número o cliente…"/></label><div className="filter-tabs">{[["ALL","Todas"],["COMPLETED","Vigentes"],["VOIDED","Anuladas"]].map(([value,label]) => <button key={value} className={status === value ? "active" : ""} onClick={() => setStatus(value)}>{label}</button>)}</div></section>
    {shown.length ? <div className="data-surface"><table className="data-table"><thead><tr><th>Venta</th><th>Cliente</th><th>Pago</th><th>Productos</th><th>Total</th><th>Estado</th><th/></tr></thead><tbody>{shown.map((sale) => <tr key={sale.id} className={sale.status === "VOIDED" ? "faded" : ""}><td data-label="Venta"><strong>{sale.number}</strong><small className="block">{new Date(sale.soldAt).toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" })}</small></td><td data-label="Cliente">{sale.customer?.name ?? "Venta de mostrador"}</td><td data-label="Pago"><span className="tag">{paymentLabels[sale.paymentMethod] ?? sale.paymentMethod}</span></td><td data-label="Productos">{sale.items.reduce((sum, item) => sum + item.quantity, 0)}</td><td data-label="Total"><strong>{formatMoney(sale.total)}</strong>{sale.status!=="VOIDED"&&<><small className="block">Pagado: {formatMoney(paymentSummary(sale).paid)}</small><small className="block">Pendiente: {formatMoney(paymentSummary(sale).balance)}</small></>}</td><td data-label="Estado"><span className={`status ${sale.status === "COMPLETED" && paymentSummary(sale).balance===0 ? "success" : "cancelled"}`}>{paymentSummary(sale).label}</span></td><td className="row-actions"><button title="Ver detalle" onClick={() => setSelected(sale)}><Eye size={17}/></button></td></tr>)}</tbody></table></div> : <EmptyState icon={ReceiptText} title="No hay ventas para mostrar" description="Registra la primera venta o cambia los filtros." action={<AccessControl permission="sales.create"><Link href="/ventas/nueva" className="button primary"><Plus size={17}/>Registrar venta</Link></AccessControl>}/>}
    <Modal open={!!selected} onClose={() => setSelected(null)} title={selected?.number ?? "Detalle de venta"} description={selected ? new Date(selected.soldAt).toLocaleString("es-CO") : ""} size="wide">{selected && <div className="sale-detail">{selected.appointment&&<p><Link href={`/citas?appointmentId=${selected.appointment.id}&date=${selected.appointment.startsAt.slice(0,10)}`}>Consultar cita asociada</Link></p>}<div className="detail-grid"><div><small>Cliente</small><strong>{selected.customer?.name ?? "Venta de mostrador"}</strong></div><div><small>Método de pago</small><strong>{paymentLabels[selected.paymentMethod]}</strong></div><div><small>Atendió</small><strong>{selected.user.name}</strong></div><div><small>Estado</small><strong>{paymentSummary(selected).label}</strong></div>{selected.cashReceived != null && <><div><small>Dinero recibido</small><strong>{formatMoney(selected.cashReceived)}</strong></div><div><small>Cambio entregado</small><strong>{formatMoney(selected.changeDue ?? 0)}</strong></div></>}</div><div className="line-items">{selected.items.map((item) => <div key={item.id}><div><strong>{item.productName}</strong><small>{item.sku} · {item.quantity} × {formatMoney(item.unitPrice)}</small>{item.inputConsumptions.length > 0 && <small className="consumption-note">Insumos: {item.inputConsumptions.map((input) => `${input.quantity} ${input.inputName}`).join(" · ")}</small>}</div><b>{formatMoney(item.lineTotal)}</b></div>)}</div><div className="totals"><span>Subtotal <b>{formatMoney(selected.subtotal)}</b></span>{selected.discount > 0 && <span>Descuentos <b>-{formatMoney(selected.discount)}</b></span>}<span className="grand-total">Total <b>{formatMoney(selected.total)}</b></span><span>Pagado <b>{formatMoney(paymentSummary(selected).paid)}</b></span><span>Saldo pendiente <b>{formatMoney(paymentSummary(selected).balance)}</b></span></div>{selected.status === "COMPLETED" && selected.paymentMethod === "CREDIT" && preferences.role === "ADMIN" && <section className="panel"><h3>Cobros de esta venta</h3>{selected.payments?.map((p, i) => <p key={i}>{new Date(p.paidAt).toLocaleDateString("es-CO", { timeZone: preferences.timezone })} · {formatMoney(Number(p.amount))} · {p.reference || "Sin referencia"}</p>)}{selected.total - (selected.payments ?? []).reduce((sum, p) => sum + Number(p.amount), 0) > 0 && <AccessControl permission="sales.create"><SalePaymentForm saleId={selected.id} timezone={preferences.timezone} unpaid={selected.total - (selected.payments ?? []).reduce((sum, p) => sum + Number(p.amount), 0)} onSaved={async () => { setSelected(null); await load(); }}/></AccessControl>}</section>}{selected.notes && <div className="note-box"><small>Notas</small><p>{selected.notes}</p></div>}{selected.status === "COMPLETED" && <div className="form-actions"><AccessControl permission="sales.delete"><button className="button danger" onClick={() => requestVoid(selected)}><Ban size={17}/>Anular y devolver stock</button></AccessControl></div>}</div>}</Modal>
    <Modal open={!!voidTarget} onClose={closeVoidModal} title="Motivo de anulación" description={voidTarget ? `Venta ${voidTarget.number}` : undefined}>
      <form onSubmit={(event) => { event.preventDefault(); void voidSale(); }} className="form-grid">
        <label className="field span-2"><span>Explica por qué se anula esta operación *</span><textarea value={voidReason} onChange={(event) => setVoidReason(event.target.value)} minLength={3} maxLength={300} autoFocus required placeholder="Ejemplo: venta registrada por duplicado"/></label>
        <div className="form-actions span-2"><button type="button" className="button secondary" onClick={closeVoidModal} disabled={voiding}>Cancelar</button><button className="button danger" disabled={voiding || voidReason.trim().length < 3}><Ban size={17}/>{voiding ? "Anulando…" : "Confirmar anulación"}</button></div>
      </form>
    </Modal>
  </>;
}
