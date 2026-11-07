"use client";
import { notifyRegister } from "@/lib/register-receipt";
import { useState, type FormEvent } from "react";
import { fetchJson, jsonRequest } from "@/lib/client";
import { dateKey } from "@/lib/bank-core";
import { zonedDateToUtc } from "@/lib/dates";
export function SalePaymentForm({ saleId, unpaid, timezone, onSaved }: { saleId: string; unpaid: number; timezone: string; onSaved: () => void | Promise<void> }) {
  const [requestKey]=useState(()=>crypto.randomUUID());
  const [amount, setAmount] = useState(unpaid), [method, setMethod] = useState("TRANSFER"), [reference, setReference] = useState(""), [date, setDate] = useState(dateKey(new Date(), timezone)), [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function save(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError("");
    try { const [year, month, day] = date.split("-").map(Number); const result=await fetchJson<{receipt:import("@/lib/register-receipt").RegisterReceipt}>(`/api/sales/${saleId}/payments`, jsonRequest("POST", { requestKey, amount, paymentMethod: method, reference: reference || null, paidAt: zonedDateToUtc(year, month, day, timezone).toISOString() })); notifyRegister("Cobro registrado",[result.receipt]); await onSaved(); }
    catch (e) { setError(e instanceof Error ? e.message : "No se pudo registrar"); } finally { setBusy(false); }
  }
  return <form className="form-grid" onSubmit={save}>{error && <div className="alert danger span-2">{error}</div>}<div className="span-2"><p>Registra un abono o paga el saldo completo.</p><button type="button" className="button secondary" disabled={busy} onClick={()=>setAmount(unpaid)}>Usar saldo completo</button></div><label className="field"><span>Importe recibido *</span><input required type="number" min=".01" max={unpaid} step=".01" value={amount} onChange={(e) => setAmount(Number(e.target.value))}/></label><label className="field"><span>Fecha del pago *</span><input required type="date" value={date} max={dateKey(new Date(), timezone)} onChange={(e) => setDate(e.target.value)}/></label><label className="field"><span>Medio de pago *</span><select value={method} onChange={(e) => setMethod(e.target.value)}><option value="TRANSFER">Transferencia</option><option value="CARD">Tarjeta</option><option value="CASH">Efectivo</option><option value="OTHER">Otro</option></select></label><label className="field"><span>Referencia bancaria</span><input maxLength={120} value={reference} onChange={(e) => setReference(e.target.value)}/></label><button className="button primary span-2" disabled={busy}>Guardar pago</button></form>;
}
