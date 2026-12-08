"use client";
import { AccessControl } from "./AccessControl";
import { useEffect, useState, type FormEvent } from "react";
import { Save, ExternalLink, Plus, Trash2 } from "lucide-react";
import { fetchJson, jsonRequest } from "@/lib/client";
import { PageHeader } from "./PageHeader";
import { LoadingState } from "./LoadingState";
import { ProductImage } from "./ProductImage";
import type { LandingEditor, LandingEditorProduct, LandingSettings } from "../../packages/landing-contract";

export function LandingPageManager() {
  const [data, setData] = useState<LandingEditor | null>(null);
  const [form, setForm] = useState<LandingSettings>({ slug: "", whatsapp: "", enabled: false, brandName: "", offerSummary: "", targetAudience: "", priceSummary: "", mainBenefit: "", differentiator: "", trafficSource: "", conversionGoal: "", primaryColor: "#263b36", buttonColor: "#263b36", contactInfo: "", logoUrl: null, bannerUrl: null });
  const [busy, setBusy] = useState(false); const [error, setError] = useState(""); const [message, setMessage] = useState("");
  const [search, setSearch] = useState(""); const [availability, setAvailability] = useState("");
  useEffect(() => { fetchJson<LandingEditor>("/api/landing").then((value) => { setData(value); if (value.page) setForm(value.page); }).catch((e) => setError(e.message)); }, []);
  useEffect(() => {
    setAvailability(""); if (form.slug.length < 3) return;
    const controller = new AbortController();
    const timer = setTimeout(() => { fetchJson<{ available: boolean }>("/api/landing/availability?slug=" + encodeURIComponent(form.slug), { signal: controller.signal })
      .then((value) => { if (!controller.signal.aborted) setAvailability(value.available ? "Dirección disponible" : "Esta dirección ya está en uso"); })
      .catch(() => { if (!controller.signal.aborted) setAvailability("Revisa el formato de la dirección"); }); }, 400);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [form.slug]);
  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(""); setMessage("");
    try {
      const page = await fetchJson<LandingSettings>("/api/landing", jsonRequest("PUT", form));
      setForm(page); setData((old) => old && ({ ...old, page })); setMessage("Configuración guardada.");
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  if (!data) return error ? <div className="alert danger">{error}</div> : <LoadingState label="Cargando landing page…"/>;
  const url = data.page && data.publicBaseUrl ? data.publicBaseUrl + "/" + data.page.slug : null;
  return <>
    <PageHeader eyebrow="Canal de ventas" title="Landing Page" description="Catálogo online con pedidos por WhatsApp."/>
    <form className="panel form-grid" onSubmit={save}>
      <div className="panel-heading span-2"><div><span className="eyebrow">Tu página de ventas</span><h2>Configuración</h2></div>{url && <a className="button secondary" href={url} target="_blank" rel="noreferrer"><ExternalLink size={16}/>Abrir página</a>}</div>
      {error && <div role="alert" className="alert danger span-2">{error}</div>}{message && <div role="status" className="alert success span-2">{message}</div>}
      <label className="field"><span>Dirección de tu página</span><input required minLength={3} maxLength={63} pattern="[a-z0-9]+(-[a-z0-9]+)*" value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value.toLowerCase() })} placeholder="nombre-de-tu-negocio"/><small>{data.publicBaseUrl ? data.publicBaseUrl + "/" : "Dirección pública pendiente de configurar por el administrador de la plataforma."}<strong>{data.publicBaseUrl ? form.slug : ""}</strong></small><small role="status">{availability}</small></label>
      <label className="field"><span>WhatsApp con código de país</span><input required type="tel" autoComplete="tel" value={form.whatsapp} onChange={(e) => setForm({ ...form, whatsapp: e.target.value })} placeholder="Código de país + número"/><small>Este número recibirá los pedidos de tu página.</small></label>
      <label className="span-2"><input type="checkbox" checked={form.enabled} onChange={(e) => setForm({ ...form, enabled: e.target.checked })}/> Activar página de ventas</label>
      <section className="landing-strategy span-2">
        <div className="panel-heading"><div><span className="eyebrow">Identidad de tu tienda</span><h3>Diseño y contacto</h3><p>Los cambios se aplican solamente a tu página de ventas.</p></div></div>
        <label className="field"><span>Color principal</span><input aria-label="Color principal" type="color" value={form.primaryColor} onChange={(e) => setForm({ ...form, primaryColor: e.target.value })}/></label>
        <label className="field"><span>Color de botones</span><input aria-label="Color de botones" type="color" value={form.buttonColor} onChange={(e) => setForm({ ...form, buttonColor: e.target.value })}/></label>
        <label className="field"><span>Información de contacto pública</span><textarea rows={3} maxLength={2000} value={form.contactInfo} onChange={(e) => setForm({ ...form, contactInfo: e.target.value })} placeholder="Dirección, horarios o correo de atención"/><small>Se mostrará en tu tienda. Publica solo los datos de contacto del negocio.</small></label>
        <div className="field"><span>Diseño predeterminado</span><button className="button secondary" type="button" onClick={() => setForm({ ...form, primaryColor: "#263b36", buttonColor: "#263b36" })}>Restablecer colores</button><small>El texto de los botones se adapta para conservar el contraste.</small></div>
        {data.page ? <>
          <AppearanceImage kind="logo" label="Logo del negocio" url={form.logoUrl} onChange={(url) => setForm((old) => ({ ...old, logoUrl: url }))}/>
          <AppearanceImage kind="banner" label="Banner principal" url={form.bannerUrl} onChange={(url) => setForm((old) => ({ ...old, bannerUrl: url }))}/>
        </> : <p>Guarda la configuración para cargar tu logo y banner.</p>}
      </section>
      <div className="landing-strategy span-2"><div className="panel-heading"><div><span className="eyebrow">Información para optimizar la conversión</span><h3>Datos de tu oferta</h3><p>El nombre, qué vendes, beneficio y diferenciador aparecen en tu tienda. Los demás datos se conservan como guía interna; el precio público siempre viene del catálogo.</p></div></div>
        <label className="field"><span>Nombre del negocio en la tienda</span><input maxLength={160} value={form.brandName} onChange={(e) => setForm({ ...form, brandName: e.target.value })} placeholder="Ej. Lucy Beauty"/></label>
        <label className="field"><span>Qué vendes</span><textarea rows={2} maxLength={5000} value={form.offerSummary} onChange={(e) => setForm({ ...form, offerSummary: e.target.value })} placeholder="Describe tu producto o servicio principal"/></label>
        <label className="field"><span>A quién va dirigido</span><textarea rows={2} maxLength={3000} value={form.targetAudience} onChange={(e) => setForm({ ...form, targetAudience: e.target.value })} placeholder="Describe tu cliente ideal"/></label>
        <label className="field"><span>Precio y moneda</span><input maxLength={300} value={form.priceSummary} onChange={(e) => setForm({ ...form, priceSummary: e.target.value })} placeholder="Ej. Desde $89.900 COP"/></label>
        <label className="field"><span>Beneficio principal</span><textarea rows={2} maxLength={3000} value={form.mainBenefit} onChange={(e) => setForm({ ...form, mainBenefit: e.target.value })} placeholder="Qué resultado o necesidad resuelve"/></label>
        <label className="field"><span>Por qué elegir tu oferta</span><textarea rows={2} maxLength={3000} value={form.differentiator} onChange={(e) => setForm({ ...form, differentiator: e.target.value })} placeholder="Tu diferenciador real"/></label>
        <label className="field"><span>De dónde llegan tus visitantes</span><select value={form.trafficSource} onChange={(e) => setForm({ ...form, trafficSource: e.target.value })}><option value="">Selecciona una fuente</option><option>Instagram</option><option>Facebook Ads</option><option>TikTok</option><option>Google</option><option>Referidos</option><option>Otro</option></select></label>
        <label className="field"><span>Objetivo de conversión</span><select value={form.conversionGoal} onChange={(e) => setForm({ ...form, conversionGoal: e.target.value })}><option value="">Selecciona un objetivo</option><option>Pedido por WhatsApp</option><option>Compra</option><option>Reserva</option><option>Registro</option><option>Consulta</option></select></label>
      </div>
      <div className="form-actions span-2"><button disabled={busy} className="button primary"><Save size={16}/>{busy ? "Guardando…" : "Guardar configuración"}</button></div>
    </form>
    <section className="panel landing-editor-products">
      <div className="panel-heading"><div><h2>Productos de tu página</h2><p>El contenido adicional solo aparece en la página de ventas.</p></div></div>
      {!data.page ? <p>Guarda primero la dirección y el WhatsApp para seleccionar productos.</p> : <>
        <label className="field"><span>Buscar producto</span><input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Nombre o categoría"/></label>
        {!data.products.length && <p>Aún no tienes productos. Agrégalos desde Productos.</p>}
        {data.products.map((p) => <div key={p.id} hidden={!(""+p.name+" "+(p.category ?? "")).toLocaleLowerCase("es").includes(search.toLocaleLowerCase("es"))}><ProductEditor product={p}/></div>)}
      </>}
    </section>
  </>;
}

function ProductEditor({ product }: { product: LandingEditorProduct }) {
  const [form, setForm] = useState(product); const [busy, setBusy] = useState(false); const [error, setError] = useState(""); const [message, setMessage] = useState("");
  const endpoint = "/api/landing/products/" + product.id;
  async function persist() { await fetchJson(endpoint, jsonRequest("PATCH", { selected: form.selected, extraDescription: form.extraDescription, attributes: form.attributes })); }
  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(""); setMessage("");
    try { await persist(); setMessage("Producto guardado."); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function upload(file?: File) {
    if (!file) return; setBusy(true); setError(""); setMessage("");
    try { await persist(); const body = new FormData(); body.set("image", file);
      const image = await fetchJson<{ id: string; url: string }>(endpoint + "/images", { method: "POST", body });
      setForm((old) => ({ ...old, images: [...old.images, image] })); setMessage("Contenido e imagen guardados.");
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function remove(id: string) {
    setBusy(true); setError("");
    try { await fetchJson(endpoint + "/images/" + id, { method: "DELETE" }); setForm((old) => ({ ...old, images: old.images.filter((image) => image.id !== id) })); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return <details className="landing-product-editor"><summary>{product.name} <small>{product.category ?? "Sin categoría"} · {form.selected ? "Seleccionado" : "Sin publicar"}{!product.active ? " · Archivado" : ""}</small></summary>
    <form onSubmit={save}><fieldset disabled={busy} className="landing-editor-fields">
      {error && <div role="alert" className="alert danger">{error}</div>}{message && <div role="status" className="alert success">{message}</div>}
      <label><input type="checkbox" checked={form.selected} onChange={(e) => setForm({ ...form, selected: e.target.checked })}/> Mostrar en mi página</label>
      {!product.active && <p>Este producto está archivado y no se mostrará mientras siga inactivo.</p>}
      <label className="field"><span>Descripción adicional</span><textarea rows={3} maxLength={5000} value={form.extraDescription} onChange={(e) => setForm({ ...form, extraDescription: e.target.value })}/></label>
      <div><strong>Atributos adicionales</strong>{form.attributes.map((attribute, index) => <div className="landing-attribute" key={index}>
        <input aria-label={"Nombre del atributo " + (index + 1)} required maxLength={80} placeholder="Atributo" value={attribute.name} onChange={(e) => setForm({ ...form, attributes: form.attributes.map((a, i) => i === index ? { ...a, name: e.target.value } : a) })}/>
        <input aria-label={"Valor del atributo " + (index + 1)} required maxLength={300} placeholder="Valor" value={attribute.value} onChange={(e) => setForm({ ...form, attributes: form.attributes.map((a, i) => i === index ? { ...a, value: e.target.value } : a) })}/>
        <button type="button" className="icon-button" aria-label={"Eliminar atributo " + (index + 1)} onClick={() => setForm({ ...form, attributes: form.attributes.filter((_, i) => i !== index) })}><Trash2 size={16}/></button>
      </div>)}<button type="button" className="button secondary" disabled={form.attributes.length >= 30} onClick={() => setForm({ ...form, attributes: [...form.attributes, { name: "", value: "" }] })}><Plus size={15}/>Agregar atributo</button></div>
      <div><strong>Imágenes adicionales</strong><p>Recomendado: 1200 × 1200 px, fondo limpio y el producto completo. Las fotos se muestran en un marco cuadrado sin recortarlas. JPG, PNG o WebP; máximo 5 MB y 8 imágenes adicionales.</p><div className="landing-editor-images">{form.images.map((image) => <div key={image.id}><ProductImage src={image.url} name={product.name}/><AccessControl permission="landing.delete"><button type="button" className="button secondary" onClick={() => remove(image.id)}>Eliminar</button></AccessControl></div>)}</div>
        <input aria-label={"Agregar imagen a " + product.name} type="file" accept="image/jpeg,image/png,image/webp" disabled={form.images.length >= 8} onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ""; }}/>
      </div>
      <button className="button primary" type="submit"><Save size={16}/>{busy ? "Guardando…" : "Guardar producto"}</button>
    </fieldset></form>
  </details>;
}


function AppearanceImage({ kind, label, url, onChange }: { kind: "logo" | "banner"; label: string; url: string | null; onChange: (url: string | null) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function change(file?: File) {
    setBusy(true); setError("");
    try {
      const body = new FormData(); if (file) body.set("image", file);
      const result = await fetchJson<{ url: string | null }>("/api/landing/appearance?kind=" + kind, { method: file ? "POST" : "DELETE", ...(file ? { body } : {}) });
      onChange(result.url);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return <div className="field"><strong>{label}</strong>
    <small>{kind === "logo" ? "Recomendado: 800 × 800 px. Sin logo personalizado se usa el del negocio o su inicial." : "Recomendado: 1920 × 960 px, sin texto importante cerca de los bordes."} JPG, PNG o WebP, máximo 5 MB. Se guarda al cargar.</small>
    {url && <div style={{ maxWidth: 260 }}><ProductImage src={url} name={label}/><button type="button" className="button secondary" disabled={busy} onClick={() => void change()}>Eliminar {label.toLowerCase()}</button></div>}
    <input aria-label={label} disabled={busy} type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => { const file = e.target.files?.[0]; if (file) void change(file); e.target.value = ""; }}/>
    {busy && <small role="status">Guardando imagen…</small>}{error && <small role="alert">{error}</small>}
  </div>;
}
