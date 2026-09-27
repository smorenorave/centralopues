"use client";

import { X } from "lucide-react";
import { useEffect } from "react";

export function Modal({ open = true, title, description, children, onClose, size = "normal" }: { open?: boolean; title: string; description?: string; children: React.ReactNode; onClose: () => void; size?: "normal" | "wide" }) {
  useEffect(() => {
    if (!open) return;
    const listener = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    document.addEventListener("keydown", listener); document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", listener); document.body.style.overflow = ""; };
  }, [open, onClose]);
  if (!open) return null;
  return <div className="modal-layer" role="presentation" onMouseDown={(event) => { if (event.currentTarget === event.target) onClose(); }}><section className={`modal ${size === "wide" ? "wide" : ""}`} role="dialog" aria-modal="true" aria-labelledby="modal-title"><header><div><h2 id="modal-title">{title}</h2>{description && <p>{description}</p>}</div><button className="icon-button" onClick={onClose} aria-label="Cerrar"><X size={20}/></button></header><div className="modal-body">{children}</div></section></div>;
}
