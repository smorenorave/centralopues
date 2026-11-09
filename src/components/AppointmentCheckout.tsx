"use client";
import { useEffect, useState } from 'react';
import type { Charge, Settlement } from '@/lib/appointment-settlement';
import { fetchJson } from '@/lib/client';
import { Modal } from './Modal';
import { useBusinessMoney } from './useBusinessMoney';

export function AppointmentCheckout({id,busy,error,onClose,onFinish}:{id:string;busy:boolean;error:string;onClose:()=>void;onFinish:(payment?:Settlement)=>void}){
  const money=useBusinessMoney();
  const [charges,setCharges]=useState<Charge[]>();
  const [amounts,setAmounts]=useState<Record<string,string>>({});
  const [method,setMethod]=useState<Settlement['method']|''>('');
  const [loadError,setLoadError]=useState('');
  useEffect(()=>{
    let active=true;
    fetchJson<Charge[]>('/api/appointments/'+id+'?view=checkout').then(rows=>{
      if(!active)return;
      setCharges(rows);
      setAmounts(Object.fromEntries(rows.map(c=>[c.key,(c.suggested/100).toFixed(2)])));
    }).catch(e=>{if(active)setLoadError(e.message);});
    return ()=>{active=false;};
  },[id]);
  const lines=(charges??[]).map(c=>({key:c.key,cents:Math.round(Number(amounts[c.key])*100),expectedBalance:c.balance}));
  const total=lines.reduce((sum,l)=>sum+l.cents,0);
  const invalid=lines.some(l=>!Number.isSafeInteger(l.cents)||l.cents<0||l.cents>l.expectedBalance);
  return <Modal title="Finalizar cita" open onClose={()=>{if(!busy)onClose();}}>
    <form className="form-grid" onSubmit={e=>{
      e.preventDefault();
      if(!charges||invalid||busy||(total>0&&!method))return;
      onFinish(total&&method?{method,lines:lines.filter(l=>l.cents>0)}:undefined);
    }}>
      {!charges&&!loadError&&<p role="status">Consultando los saldos…</p>}
      {(loadError||error)&&<p className="alert danger span-2" role="alert">{loadError||error}</p>}
      {charges?.map(c=><section className={'booking-section span-2 '+(c.kind==='bond'?'booking-bonds':'booking-services')} key={c.key}>
        <h3>{c.kind==='bond'?'Abono a la compra del bono':'Servicios individuales'}</h3>
        <p>{c.label}</p>
        <p>{c.kind==='bond'?'Pendiente de la compra completa':'Pendiente de estos servicios'} · <strong>{money(c.balance/100)}</strong></p>
        {c.balance>0?<label className="field"><span>Importe recibido hoy</span><input type="number" min="0" max={c.balance/100} step=".01" required disabled={busy} value={amounts[c.key]??''} onChange={e=>setAmounts({...amounts,[c.key]:e.target.value})}/></label>:<strong>Sin saldo pendiente</strong>}
      </section>)}
      {charges?.some(c=>c.balance>0)&&<p className="muted span-2">Confirma el importe que entregó el cliente. Si queda pendiente, indica 0.</p>}
      {total>0&&<label className="field span-2"><span>Medio de pago recibido</span><select required value={method} disabled={busy} onChange={e=>setMethod(e.target.value as Settlement['method'])}><option value="">Seleccionar medio de pago</option><option value="CASH">Efectivo</option><option value="CARD">Tarjeta</option><option value="TRANSFER">Transferencia</option><option value="OTHER">Otro</option></select></label>}
      <div className="form-actions span-2"><button type="button" className="button secondary" disabled={busy} onClick={onClose}>Volver</button><button className="button primary" disabled={!charges||busy||invalid||Boolean(total&&!method)}>{busy?'Finalizando…':total>0?'Finalizar y registrar '+money(total/100):'Finalizar sin cobro'}</button></div>
    </form>
  </Modal>;
}
