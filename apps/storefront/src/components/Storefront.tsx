"use client";
/* eslint-disable @next/next/no-img-element */
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ArrowDown, ArrowUpRight, MessageCircle, Package, Search, Minus, Plus, X, ZoomIn, ArrowLeft, Check } from "lucide-react";
import type { PublicLanding, PublicProduct } from "../../../../packages/landing-contract";

function money(value: number, currency: string) {
  return new Intl.NumberFormat("es-CO", { style: "currency", currency, maximumFractionDigits: Number.isInteger(value) ? 0 : 2 }).format(value);
}
function contrast(hex: string) {
  const rgb = hex.replace("#", "").match(/.{2}/g)?.map((part) => { const c = parseInt(part, 16) / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; }) ?? [0, 0, 0];
  return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722 > .179 ? "#111916" : "#ffffff";
}
function priceOf(p: PublicProduct) {
  const choices = p.variants.filter((v) => v.available);
  return (choices.length ? choices : p.variants).reduce<{ price: number; originalPrice: number } | null>((best, v) => !best || v.price < best.price ? v : best, null) ?? p;
}
function Photo({ src, name, priority = false }: { src?: string | null; name: string; priority?: boolean }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  return src && !failed ? <img src={src} alt={name} width={1200} height={1200} loading={priority ? "eager" : "lazy"} fetchPriority={priority ? "high" : "auto"} onError={() => setFailed(true)}/> : <span className="photo-placeholder"><Package size={42} strokeWidth={1.2}/><span>Imagen no disponible</span></span>;
}
function Price({ price, originalPrice, currency, from = false }: { price: number; originalPrice: number; currency: string; from?: boolean }) {
  return <span className="price">{from && <small>Desde</small>}<strong>{money(price, currency)}</strong>{originalPrice > price && <del>{money(originalPrice, currency)}</del>}</span>;
}

export function Storefront({ initial }: { initial: PublicLanding }) {
  const [data, setData] = useState(initial);
  const [search, setSearch] = useState(""); const [category, setCategory] = useState("");
  const [selected, setSelected] = useState(""); const [unavailable, setUnavailable] = useState(false); const [refreshError, setRefreshError] = useState("");
  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/store/" + initial.slug, { cache: "no-store" });
      if (response.status === 404) { setUnavailable(true); return; }
      if (!response.ok) throw new Error("No pudimos actualizar el catálogo.");
      setData(await response.json()); setUnavailable(false); setRefreshError("");
    } catch (error) { setRefreshError((error as Error).message); }
  }, [initial.slug]);
  useEffect(() => {
    const onFocus = () => { void refresh(); };
    const timer = setInterval(() => { if (document.visibilityState === "visible") void refresh(); }, 30000);
    window.addEventListener("focus", onFocus);
    return () => { clearInterval(timer); window.removeEventListener("focus", onFocus); };
  }, [refresh]);
  useEffect(() => {
    const read = () => setSelected(window.location.hash.startsWith("#producto-") ? window.location.hash.slice(10) : "");
    read(); window.addEventListener("hashchange", read); window.addEventListener("popstate", read);
    return () => { window.removeEventListener("hashchange", read); window.removeEventListener("popstate", read); };
  }, []);
  function open(id: string) { window.history.pushState(null, "", "#producto-" + id); setSelected(id); }
  function close() { window.history.replaceState(null, "", "#productos"); setSelected(""); }
  if (unavailable) return <main className="status-page"><h1>Esta página ya no está disponible.</h1><p>Confirma la dirección con el negocio.</p></main>;
  const categories = [...new Set(data.products.map((p) => p.category).filter((value): value is string => !!value))];
  const normalize = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es");
  const shown = data.products.filter((p) => (!category || p.category === category) && normalize(p.name + " " + (p.category ?? "") + " " + (p.brand ?? "")).includes(normalize(search)));
  const product = data.products.find((p) => p.id === selected);
  const primary = data.primaryColor || "#263b36"; const button = data.buttonColor || "#263b36";
  const theme = { "--brand": primary, "--brand-text": contrast(primary), "--button": button, "--button-text": contrast(button) } as CSSProperties;
  const contact = data.whatsapp ? "https://wa.me/" + data.whatsapp : null;
  return <div className="store" style={theme}>
    <a className="skip-link" href="#productos">Ir al catálogo</a>
    <header className="site-header"><a className="business-brand" href="#inicio">{data.logoUrl ? <img src={data.logoUrl} alt="" width={52} height={52}/> : <span className="brand-monogram">{data.name.slice(0, 1).toUpperCase()}</span>}<span>{data.name}</span></a><nav aria-label="Navegación principal"><a href="#productos">Catálogo</a>{contact && <a className="header-contact" href={contact} target="_blank" rel="noreferrer"><MessageCircle size={18}/><span>Hablemos</span></a>}</nav></header>
    <main id="inicio">
      <section className={"hero " + (!data.bannerUrl ? "hero-simple" : "")}>
        <div className="hero-copy"><span className="eyebrow">La tienda de {data.name}</span><h1>{data.mainBenefit || "Encuentra tu próximo favorito."}</h1><p>{data.offerSummary || "Explora nuestros productos, elige a tu gusto y haz tu pedido directamente por WhatsApp."}</p><a className="primary-button" href="#productos">Explorar productos <ArrowDown size={18}/></a><span className="hero-note"><MessageCircle size={16}/>Compra en una conversación</span></div>
        {data.bannerUrl && <div className="hero-banner"><img src={data.bannerUrl} alt={"Conoce " + data.name} width={1920} height={960} fetchPriority="high"/></div>}
      </section>
      <section id="productos" className="catalog">
        <div className="catalog-heading"><div><span className="eyebrow">Descubre lo que tenemos para ti</span><h2>Nuestros productos</h2></div><span className="catalog-count">{data.products.length} productos · Más vendidos primero</span></div>
        <div className="catalog-tools"><label className="search"><Search size={20}/><input aria-label="Buscar productos" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Busca tu próximo favorito"/></label><div className="category-tabs" aria-label="Filtrar por categoría"><button aria-pressed={!category} onClick={() => setCategory("")}>Todos</button>{categories.map((c) => <button key={c} aria-pressed={category === c} onClick={() => setCategory(c)}>{c}</button>)}</div></div>
        {refreshError && <p className="notice" role="status">{refreshError} <button onClick={() => void refresh()}>Actualizar</button></p>}
        {!shown.length ? <div className="empty-state"><Package size={36}/><h3>{data.products.length ? "No encontramos ese producto" : "Estamos preparando el catálogo"}</h3><p>{data.products.length ? "Prueba otro nombre o categoría." : "Vuelve pronto para descubrir nuestros productos."}</p>{data.products.length > 0 && <button className="secondary-button" onClick={() => { setSearch(""); setCategory(""); }}>Ver todos los productos</button>}</div> :
          <div className="product-grid">{shown.map((p) => {
            const price = priceOf(p); const available = p.variants.length ? p.variants.some((v) => v.available) : p.available;
            return <article className="product-card" key={p.id}><button className="card-link" onClick={() => open(p.id)} aria-label={"Ver producto: " + p.name}>
              <span className="product-photo"><Photo src={p.images[0] || p.variants.find((v) => v.imageUrl)?.imageUrl} name={p.name}/>{!available ? <span className="badge sold-out">Agotado</span> : price.originalPrice > price.price && <span className="badge">Oferta</span>}<span className="photo-arrow"><ArrowUpRight size={22}/></span></span>
              <span className="product-info"><span className="product-category">{p.brand || p.category || "Catálogo"}</span><span className="product-name">{p.name}</span><Price {...price} currency={data.currency} from={p.variants.length > 1}/><span className="card-bottom"><span>{p.variants.length ? p.variants.length + " opciones" : p.unit}</span><span>Ver producto <ArrowUpRight size={15}/></span></span></span>
            </button></article>;
          })}</div>}
      </section>
      {data.differentiator && <section className="store-note"><span className="eyebrow">Conoce nuestro negocio</span><p>{data.differentiator}</p></section>}
    </main>
    <footer><div><strong>{data.name}</strong>{data.contactInfo && <p>{data.contactInfo}</p>}{contact && <a href={contact} target="_blank" rel="noreferrer"><MessageCircle size={18}/>Contactar por WhatsApp</a>}</div><span className="powered">Con Centralo Pues</span></footer>
    {contact && !product && <a className="floating-contact" href={contact} target="_blank" rel="noreferrer" aria-label="Consultar por WhatsApp"><MessageCircle size={24}/></a>}
    {product && <ProductDetail key={product.id} product={product} data={data} refresh={refresh} close={close}/>}
  </div>;
}

function Modal({ children, label, close, className = "" }: { children: ReactNode; label: string; close: () => void; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!; const previous = document.activeElement as HTMLElement | null;
    const old = document.body.style.overflow; document.body.style.overflow = "hidden"; dialog.showModal();
    return () => { dialog.close(); document.body.style.overflow = old; previous?.focus(); };
  }, []);
  return <dialog ref={ref} aria-label={label} className={"modal " + className} onCancel={(e) => { e.preventDefault(); e.stopPropagation(); close(); }} onClick={(e) => { if (e.target === e.currentTarget) close(); }}>{children}</dialog>;
}
function ProductDetail({ product: p, data, refresh, close }: { product: PublicProduct; data: PublicLanding; refresh: () => Promise<void>; close: () => void }) {
  const [variantId, setVariantId] = useState(p.variants.length === 1 ? p.variants[0].id : "");
  const [quantity, setQuantity] = useState(1); const [imageIndex, setImageIndex] = useState(0);
  const [zoom, setZoom] = useState(false); const [scale, setScale] = useState(1);
  const [busy, setBusy] = useState(false); const [error, setError] = useState(""); const choicesRef = useRef<HTMLSelectElement>(null);
  const variant = p.variants.find((v) => v.id === variantId);
  const images = [...new Set([...(variant?.imageUrl ? [variant.imageUrl] : []), ...p.images, ...p.variants.flatMap((v) => v.imageUrl ? [v.imageUrl] : [])])];
  const image = images[Math.min(imageIndex, Math.max(0, images.length - 1))];
  const pricing = variant ?? priceOf(p);
  const available = variant ? variant.available : p.variants.length ? p.variants.some((v) => v.available) : p.available;
  const ready = !p.variants.length || !!variant;
  const total = Math.round(pricing.price * 100) * quantity / 100;
  async function order() {
    if (!ready) { setError("Elige una opción para preparar tu pedido."); choicesRef.current?.focus(); return; }
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/store/" + data.slug + "/order", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ productId: p.id, variantId: variant?.id ?? null, quantity, expectedPrice: pricing.price }) });
      const result = await response.json();
      if (!response.ok) { await refresh(); throw new Error(result.error ?? "No pudimos preparar tu pedido."); }
      const target = new URL(result.url);
      if (target.origin !== "https://wa.me") throw new Error("No pudimos preparar tu pedido.");
      window.location.assign(target.href);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return <Modal label={p.name} close={close}>
    <div className="detail-shell">
      <header className="detail-header"><button className="back-button" onClick={close}><ArrowLeft size={18}/>Seguir explorando</button><button className="icon-button" aria-label="Cerrar producto" onClick={close}><X/></button></header>
      <div className="detail-grid">
        <section className="gallery" aria-label="Galería del producto"><button className="main-photo" disabled={!image} onClick={() => { setScale(1); setZoom(true); }} aria-label="Ampliar imagen del producto"><Photo src={image} name={p.name} priority/>{image && <span className="zoom-hint"><ZoomIn size={18}/>Ampliar imagen</span>}</button>
          {images.length > 1 && <div className="image-thumbs">{images.map((src, i) => <button key={src} aria-label={"Ver imagen " + (i + 1)} aria-pressed={imageIndex === i} onClick={() => setImageIndex(i)}><Photo src={src} name={"Vista " + (i + 1) + " de " + p.name}/></button>)}</div>}
        </section>
        <section className="detail-info"><span className="eyebrow">{p.brand || p.category || "Nuestro catálogo"}</span><h2>{p.name}</h2><Price {...pricing} currency={data.currency} from={!ready}/><span className={"availability " + (!available ? "unavailable" : "")}>{available ? <><Check size={15}/>Disponible</> : "Agotado"}</span>
          {p.description && <p className="description">{p.description}</p>}
          <div className="selection">
            {p.variants.length > 0 && <label className="option-label">Elige tu opción<select ref={choicesRef} value={variant?.id ?? ""} onChange={(e) => { setVariantId(e.target.value); setImageIndex(0); setError(""); }}><option value="">Selecciona una opción</option>{p.variants.map((v) => <option key={v.id} value={v.id} disabled={!v.available}>{v.name} · {money(v.price, data.currency)}{!v.available ? " · Agotado" : ""}</option>)}</select></label>}
            <div className="quantity-row"><label htmlFor="product-quantity">Cantidad <small> / {p.unit}</small></label><div className="quantity"><button aria-label="Reducir cantidad" disabled={quantity <= 1 || busy} onClick={() => setQuantity((q) => q - 1)}><Minus size={16}/></button><input id="product-quantity" aria-label="Cantidad" type="number" inputMode="numeric" min={1} max={9999} step={1} value={quantity} disabled={busy} onChange={(e) => setQuantity(Math.min(9999, Math.max(1, Math.trunc(Number(e.target.value) || 1))))}/><button aria-label="Aumentar cantidad" disabled={quantity >= 9999 || busy} onClick={() => setQuantity((q) => q + 1)}><Plus size={16}/></button></div></div>
          </div>
          <div className="purchase-panel"><div className="order-total" aria-live="polite"><span>Total {ready ? "" : "desde"}</span><strong>{money(total, data.currency)}</strong></div>{error && <p className="order-error" role="alert">{error}</p>}<button className="primary-button buy-button" disabled={busy || !available} onClick={order}><MessageCircle size={20}/>{busy ? "Preparando pedido…" : available ? "Comprar por WhatsApp" : "Producto agotado"}<ArrowUpRight size={18}/></button><p className="purchase-note">Revisa tu pedido y acuerda la entrega con el negocio por WhatsApp.</p></div>
          {(p.extraDescription || p.features || variant?.description || p.attributes.length || variant?.attributes.length) ? <div className="product-details"><h3>Detalles del producto</h3>{variant?.description && variant.description !== p.description && <p>{variant.description}</p>}{p.extraDescription && <p>{p.extraDescription}</p>}{p.features && <p>{p.features}</p>}<dl>{[...p.attributes, ...(variant?.attributes ?? [])].map((a, i) => <div key={i}><dt>{a.name}</dt><dd>{a.value}</dd></div>)}</dl></div> : null}
          <small className="reference">Referencia: {variant?.sku ?? p.sku}</small>
        </section>
      </div>
    </div>
    {zoom && <Modal className="zoom-modal" label={"Imagen ampliada de " + p.name} close={() => setZoom(false)}><div className="zoom-shell"><header><span>Detalle de imagen</span><div><button className="icon-button" aria-label="Reducir zoom" disabled={scale <= 1} onClick={() => setScale((s) => s - .5)}><Minus/></button><span aria-live="polite">{Math.round(scale * 100)}%</span><button className="icon-button" aria-label="Aumentar zoom" disabled={scale >= 3} onClick={() => setScale((s) => s + .5)}><Plus/></button><button className="icon-button" aria-label="Cerrar imagen ampliada" onClick={() => setZoom(false)}><X/></button></div></header><div className="zoom-viewport"><img src={image} alt={p.name} style={{ width: scale * 100 + "%", maxWidth: "none" }}/></div><p>Usa + para ampliar y desplázate para explorar la imagen.</p></div></Modal>}
  </Modal>;
}


