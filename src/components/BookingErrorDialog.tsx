"use client";
import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { CalendarX2, X } from 'lucide-react';

export function BookingErrorDialog({message,onClose,children,buttonLabel="Volver a las sesiones",title="No se pudo reservar"}:{message:string;onClose:()=>void;buttonLabel?:string;title?:string;children?:React.ReactNode}) {
  const dialog=useRef<HTMLDialogElement>(null),titleId=useId(),descriptionId=useId();
  useEffect(()=>{
    if(!message)return;
    const previous=document.activeElement as HTMLElement|null;
    const element=dialog.current;
    element?.showModal();
    return()=>{element?.close();previous?.focus();};
  },[message]);
  if(!message)return null;
  const readable=message.replace(/(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2})/g,'$3/$2/$1 a las $4').replace(/\.\./g,'.');
  return createPortal(<dialog ref={dialog} className="booking-error-dialog" aria-labelledby={titleId} aria-describedby={descriptionId} onCancel={e=>{e.preventDefault();onClose();}} onKeyDown={e=>{if(e.key==='Escape')e.stopPropagation();}}>
    <header><span className="booking-error-icon"><CalendarX2 size={26}/></span><button type="button" className="icon-button" aria-label="Cerrar aviso" onClick={onClose}><X size={20}/></button></header>
    <h2 id={titleId}>{title}</h2>
    <p id={descriptionId} className="booking-error-message">{readable}</p>
    <p className="muted">Tus fechas se conservan.</p>
    {children}<footer><button type="button" autoFocus className="button primary" onClick={onClose}>{buttonLabel}</button></footer>
  </dialog>,document.body);
}
