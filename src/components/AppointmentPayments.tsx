"use client";
import { useCallback, useEffect, useState } from 'react';
import { fetchJson } from '@/lib/client';
import type { Bond } from './CustomerAppointmentHistory';
import { SalePaymentForm } from './SalePaymentForm';
import { useBusinessPreferences } from './BusinessPreferences';
import { useBusinessMoney } from './useBusinessMoney';
export function AppointmentPayments({customerId,lineIds}:{customerId:string;lineIds:string[]}) {
 const [bonds,setBonds]=useState<Bond[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(''),[paying,setPaying]=useState<string|null>(null);
 const {role,timezone}=useBusinessPreferences(),money=useBusinessMoney();
 const load=useCallback(async()=>{setError('');try{const data=await fetchJson<{bonds:Bond[]}>(`/api/customers/${customerId}/appointments`);setBonds(data.bonds);}catch(e){setError((e as Error).message);}finally{setLoading(false);}},[customerId]);
 useEffect(()=>{void load();const refresh=()=>void load();window.addEventListener('focus',refresh);const timer=setInterval(refresh,30000);return()=>{window.removeEventListener('focus',refresh);clearInterval(timer);};},[load]);
 const purchases=[...new Map(bonds.filter(b=>b.lines.some(l=>lineIds.includes(l.id))).map(b=>[b.saleId,b])).values()];
 return <section className="booking-section booking-bonds"><h3>Compra del bono</h3>{loading&&<p>Consultando saldo…</p>}{error&&<p className="alert danger">No se pudo consultar el saldo: {error}</p>}{!loading&&!error&&purchases.map(b=><div className="agenda-bond" key={b.saleId}><strong>{b.name}</strong><dl className="payment-summary-grid"><div><dt>Total de la compra</dt><dd>{money(b.purchaseTotal)}</dd></div><div><dt>Pagado</dt><dd>{money(b.paid)}</dd></div><div><dt>Pendiente</dt><dd>{money(b.balance)}</dd></div></dl><p className={b.balance>0?'alert danger':'alert success'}><strong>{!b.active?'Compra anulada':b.balance>0?`Pendiente de pago: ${money(b.balance)}`:'Pagado'}</strong></p><details className="ui-secondary-details"><summary>Detalle de la compra</summary><p>Venta {b.saleNumber}. Saldo de la compra completa, compartido entre sus sesiones. No se cobra de nuevo por cita.</p></details>{b.active&&b.balance>0&&(role==='ADMIN'?<><button type="button" className="button primary" onClick={()=>setPaying(paying===b.saleId?null:b.saleId)}>Registrar otro abono al bono</button>{paying===b.saleId&&<SalePaymentForm key={`${b.saleId}:${b.balance}`} saleId={b.saleId} unpaid={b.balance} timezone={timezone} onSaved={async()=>{setPaying(null);await load();}}/>}</>:<p>Un administrador puede registrar el siguiente abono.</p>)}</div>)}</section>;
}
