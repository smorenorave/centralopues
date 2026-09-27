"use client";

import Image from "next/image";
import { ZoomIn, X } from "lucide-react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

export function ProductImage({ src, name, className = "product-image", zoomable = false }: { src: string | null; name: string; className?: string; zoomable?: boolean }) {
  const [failed, setFailed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  useEffect(() => setFailed(false), [src]);
  useEffect(() => {
    if (!expanded) return;
    const closeWithEscape = (event: KeyboardEvent) => { if (event.key === "Escape") setExpanded(false); };
    document.addEventListener("keydown", closeWithEscape);
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", closeWithEscape); document.body.style.overflow = ""; };
  }, [expanded]);
  const available = !!src && !failed;
  return <>
    <span className={`${className}${zoomable && available ? " zoomable-image" : ""}`} aria-label={available ? undefined : `Sin imagen para ${name}`}>
      {available ? <Image src={src} alt={name} fill sizes="(max-width: 650px) 44vw, 240px" unoptimized onError={() => setFailed(true)}/> : <b aria-hidden="true">{name.slice(0, 1).toUpperCase()}</b>}
      {zoomable && available && <button type="button" className="image-zoom-button" aria-label={`Ampliar imagen de ${name}`} title="Ampliar imagen" onClick={() => setExpanded(true)}><ZoomIn size={15}/></button>}
    </span>
    {expanded && available && createPortal(<div className="image-lightbox" role="presentation" onMouseDown={(event) => { if (event.currentTarget === event.target) setExpanded(false); }}>
      <section role="dialog" aria-modal="true" aria-label={`Imagen ampliada de ${name}`}>
        <header><strong>{name}</strong><button type="button" aria-label="Cerrar imagen ampliada" onClick={() => setExpanded(false)}><X size={21}/></button></header>
        <div className="image-lightbox-preview"><Image src={src} alt={name} fill sizes="96vw" unoptimized/></div>
      </section>
    </div>, document.body)}
  </>;
}
