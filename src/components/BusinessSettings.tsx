"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { Building2, Camera, FileUp, Save, Sparkles, Trash2 } from "lucide-react";
import { fetchJson, jsonRequest, waitForJob } from "@/lib/client";
import { LoadingState } from "./LoadingState";
import { PageHeader } from "./PageHeader";
import { ProductImage } from "./ProductImage";
import { AgendaSettings } from "./AgendaSettings";
import { CredentialsSettings } from "./CredentialsSettings";
import { contrastText, readableColor, defaultAppearance, type Appearance, type BusinessMode } from "@/lib/business-preferences";

type Business = { id: string; name: string; slug: string | null; phone: string | null; address: string | null; taxId: string | null; currency: string; timezone: string; logoUrl: string | null; appointmentsEnabled: boolean; businessMode: BusinessMode; appearance: Appearance; logoSize: number };
type BusinessForm = { name: string; phone: string; address: string; taxId: string; currency: string; timezone: string; appointmentsEnabled: boolean; businessMode: BusinessMode; appearance: Appearance; logoSize: number };

export function BusinessSettings() {
  const [business, setBusiness] = useState<Business | null>(null);
  const [form, setForm] = useState<BusinessForm | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [removeLogo, setRemoveLogo] = useState(false);

  useEffect(() => {
    fetchJson<Business>("/api/business").then((data) => {
      setBusiness(data); setLogoPreview(data.logoUrl);
      setForm({ name: data.name, phone: data.phone ?? "", address: data.address ?? "", taxId: data.taxId ?? "", currency: data.currency, timezone: data.timezone, appointmentsEnabled: data.appointmentsEnabled, businessMode: data.businessMode, appearance: data.appearance, logoSize: data.logoSize });
    }).catch((caught) => setError(caught instanceof Error ? caught.message : "Error al cargar"));
  }, []);
  useEffect(() => () => { if (logoPreview?.startsWith("blob:")) URL.revokeObjectURL(logoPreview); }, [logoPreview]);

  function chooseLogo(file: File | undefined) {
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) { setError("Formato no permitido. Usa JPG, PNG o WebP."); return; }
    if (file.size > 5 * 1024 * 1024) { setError("El logo debe pesar máximo 5 MB."); return; }
    if (logoPreview?.startsWith("blob:")) URL.revokeObjectURL(logoPreview);
    setLogoFile(file); setLogoPreview(URL.createObjectURL(file)); setRemoveLogo(false); setError("");
  }

  async function save(event: FormEvent) {
    event.preventDefault(); if (!form) return;
    setSaving(true); setError(""); setMessage("");
    try {
      let updated = await fetchJson<Business>("/api/business", jsonRequest("PATCH", form));
      if (logoFile) {
        const data = new FormData(); data.set("image", logoFile);
        const queued = await fetchJson<{ jobId: string }>("/api/business/logo", { method: "POST", body: data });
        const job = await waitForJob(queued.jobId);
        updated = { ...updated, logoUrl: typeof job.result?.logoUrl === "string" ? job.result.logoUrl : updated.logoUrl };
      } else if (removeLogo) {
        await fetchJson("/api/business/logo", { method: "DELETE" });
        updated = { ...updated, logoUrl: null };
      }
      setBusiness(updated); setLogoFile(null); setLogoPreview(updated.logoUrl); setRemoveLogo(false); setMessage("Configuración guardada.");
      window.dispatchEvent(new CustomEvent("business-preferences-updated", { detail: updated }));
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Error al guardar"); }
    finally { setSaving(false); }
  }

  function clearLogo() {
    if (logoPreview?.startsWith("blob:")) URL.revokeObjectURL(logoPreview);
    setLogoFile(null); setLogoPreview(null); setRemoveLogo(!!business?.logoUrl);
  }

  if (!business || !form) return error ? <div className="alert danger">{error}</div> : <LoadingState label="Cargando configuración…"/>;
  return <>
    <PageHeader eyebrow="Administración" title="Configuración del negocio" description="Datos, apariencia y preferencias del negocio."/>
    <nav className="settings-shortcuts" aria-label="Herramientas de configuración">
      <a href="#informacion-negocio" className="button secondary">Información del negocio</a>
      {business.appointmentsEnabled && business.businessMode !== "PRODUCTS" && <a href="#agenda-espacios" className="button secondary">Agenda y espacios</a>}
      <a href="#apariencia-negocio" className="button secondary">Apariencia</a>
      <Link href="/landing-page" className="button secondary"><Sparkles size={18}/>Landing Page</Link>
      <Link href="/importar" className="button secondary"><FileUp size={18}/>Importar datos</Link>
    </nav>
    <section className="settings-layout">
      <form className="panel form-grid" onSubmit={save}>
        <div id="informacion-negocio" className="panel-heading span-2"><div><span className="eyebrow">Perfil comercial</span><h2>Información del negocio</h2></div><Building2 size={21}/></div>
        {error && <div className="alert danger span-2">{error}</div>}{message && <div className="alert success span-2">{message}</div>}
        <label className="field span-2"><span>¿Qué comercializa tu negocio?</span><select value={form.businessMode} onChange={(event) => setForm({ ...form, businessMode: event.target.value as BusinessMode })}><option value="PRODUCTS">Productos</option><option value="SERVICES">Servicios</option><option value="BOTH">Productos y servicios</option></select><small>La modalidad adapta las operaciones actuales. Las ventas históricas permanecen en ventas, balances y reportes.</small></label>
        <label className="field span-2"><span>Módulo de citas</span><select value={String(form.appointmentsEnabled)} onChange={(event) => setForm({ ...form, appointmentsEnabled: event.target.value === "true" })}><option value="true">Activado</option><option value="false">Desactivado</option></select><small>Solo afecta a este negocio. Conserva las citas, los bonos y el historial.</small></label>
        <label className="field span-2"><span>Nombre *</span><input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required/></label>
        <label className="field"><span>Identificación tributaria</span><input value={form.taxId} onChange={(event) => setForm({ ...form, taxId: event.target.value })}/></label>
        <label className="field"><span>Teléfono</span><input value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })}/></label>
        <label className="field span-2"><span>Dirección</span><input value={form.address} onChange={(event) => setForm({ ...form, address: event.target.value })}/></label>
        <label className="field"><span>Moneda</span><select value={form.currency} onChange={(event) => setForm({ ...form, currency: event.target.value })}><option value="COP">COP · Peso colombiano</option><option value="USD">USD · Dólar</option><option value="EUR">EUR · Euro</option><option value="MXN">MXN · Peso mexicano</option></select></label>
        <label className="field"><span>Zona horaria</span><select value={form.timezone} onChange={(event) => setForm({ ...form, timezone: event.target.value })}><option value="America/Bogota">America/Bogota</option><option value="America/Mexico_City">America/Mexico_City</option><option value="America/Lima">America/Lima</option><option value="America/New_York">America/New_York</option><option value="Europe/Madrid">Europe/Madrid</option></select></label>
        <div id="apariencia-negocio" className="panel-heading span-2"><div><span className="eyebrow">Personalización</span><h2>Apariencia</h2></div><button type="button" className="button secondary" onClick={() => setForm({ ...form, appearance: { ...defaultAppearance } })}>Restaurar colores originales</button></div>
        {(Object.keys(defaultAppearance) as (keyof Appearance)[]).map((key) => <label className="field color-field" key={key}><span>{{ primary: "Color principal", secondary: "Color secundario", background: "Fondo", buttons: "Botones", menu: "Menús", headings: "Encabezados", highlights: "Elementos destacados" }[key]}</span><div><input aria-label={`Selector ${key}`} type="color" value={/^#[\da-f]{6}$/i.test(form.appearance[key]) ? form.appearance[key] : defaultAppearance[key]} onChange={(e) => setForm({ ...form, appearance: { ...form.appearance, [key]: e.target.value } })}/><input aria-label={`Código HEX ${key}`} value={form.appearance[key]} pattern="#[0-9a-fA-F]{6}" maxLength={7} required onChange={(e) => setForm({ ...form, appearance: { ...form.appearance, [key]: e.target.value } })}/></div></label>)}
        <div className="appearance-preview span-2" style={{ background: form.appearance.background, color: contrastText(/^#[\da-f]{6}$/i.test(form.appearance.background) ? form.appearance.background : defaultAppearance.background) }}><aside style={{ background: form.appearance.menu, color: contrastText(/^#[\da-f]{6}$/i.test(form.appearance.menu) ? form.appearance.menu : defaultAppearance.menu) }}>Menú del negocio</aside><section><small>Vista previa · los cambios se aplican al guardar</small><h3 style={{ color: readableColor(/^#[\da-f]{6}$/i.test(form.appearance.headings) ? form.appearance.headings : defaultAppearance.headings, /^#[\da-f]{6}$/i.test(form.appearance.background) ? form.appearance.background : defaultAppearance.background) }}>{form.name}</h3><span style={{ color: form.appearance.primary }}>Color principal</span><span style={{ color: form.appearance.secondary }}>Color secundario</span><b style={{ background: form.appearance.highlights, color: contrastText(/^#[\da-f]{6}$/i.test(form.appearance.highlights) ? form.appearance.highlights : defaultAppearance.highlights) }}>Destacado</b><button type="button" style={{ background: form.appearance.buttons, color: contrastText(/^#[\da-f]{6}$/i.test(form.appearance.buttons) ? form.appearance.buttons : defaultAppearance.buttons) }}>Botón de ejemplo</button></section></div>
        <div className="product-image-field span-2">
          <ProductImage src={logoPreview} name={form.name || "Negocio"} className="business-logo-preview"/>
          <div><strong>Logo del negocio</strong><p>Menú y catálogo · JPG, PNG o WebP · Máximo 5 MB.</p><div><label className="button secondary image-picker"><Camera size={17}/>{logoPreview ? "Cambiar logo" : "Subir logo"}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => chooseLogo(event.target.files?.[0])}/></label>{logoPreview && <button type="button" className="button subtle danger-action" onClick={clearLogo}><Trash2 size={16}/>Eliminar logo</button>}</div></div>
        </div>
        <label className="field span-2"><span>Tamaño del logo: {form.logoSize} px</span><input type="range" min={28} max={88} value={form.logoSize} onChange={(event) => setForm({ ...form, logoSize: Number(event.target.value) })}/><div style={{ width: form.logoSize, height: form.logoSize }}><ProductImage src={logoPreview} name={form.name} className="logo-size-preview"/></div></label>
        <div className="form-actions span-2"><button className="button primary" disabled={saving}><Save size={17}/>{saving ? "Guardando…" : "Guardar configuración"}</button></div>
      </form>
      {business.appointmentsEnabled && business.businessMode !== "PRODUCTS" && <section id="agenda-espacios" className="panel" style={{gridColumn:"1 / -1"}}><div className="panel-heading"><div><span className="eyebrow">Agendamiento</span><h2>Agenda y espacios de trabajo</h2><p>Capacidad y horarios. Reprograma las citas antes de retirar un espacio.</p></div></div><AgendaSettings/></section>}
      <CredentialsSettings/>
    </section>
  </>;
}
