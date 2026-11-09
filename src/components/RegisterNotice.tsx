"use client";
import { useEffect, useState } from 'react';
import { CheckCircle2, X } from 'lucide-react';
import type { RegisterReceipt } from '@/lib/register-receipt';
import { useBusinessMoney } from './useBusinessMoney';

type Notice = {title: string; receipts: RegisterReceipt[]};
export function RegisterNotice() {
  const [queue, setQueue] = useState<Notice[]>([]);
  const money = useBusinessMoney();
  useEffect(() => {
    const handle = (event: Event) => {
      const notice = (event as CustomEvent<Notice>).detail;
      setQueue(current => [...current, notice]);
    };
    window.addEventListener('register-confirmed', handle);
    return () => window.removeEventListener('register-confirmed', handle);
  }, []);
  const notice = queue[0];
  if (!notice) return null;
  return <aside className="register-notice" aria-label="Confirmación de caja">
    <div role="status" aria-live="polite" aria-atomic="true">
      <strong><CheckCircle2 size={18} aria-hidden="true"/> {notice.title}</strong>
      {notice.receipts.map(r => <div key={r.saleId}><b>Venta {r.number}</b><br/>
        Registrado en caja en esta operación: {money(r.collected)}<br/>Saldo pendiente: {money(r.pending)}
      </div>)}
    </div>
    <button type="button" className="icon-button" aria-label="Cerrar confirmación de caja" onClick={() => setQueue(q=>q.slice(1))}><X size={18}/></button>
  </aside>;
}
