"use client";

import { FormEvent, useEffect, useState } from "react";
import { Building2, Camera, Save, Trash2 } from "lucide-react";
import { fetchJson, jsonRequest, waitForJob } from "@/lib/client";
import { LoadingState } from "./LoadingState";
import { PageHeader } from "./PageHeader";
import { ProductImage } from "./ProductImage";
import { CredentialsSettings } from "./CredentialsSettings";

type Business = { id: string; name: string; slug: string | null; phone: string | null; address: string | null; taxId: string | null; currency: string; timezone: string; logoUrl: string | null };
type BusinessForm = { name: string; phone: string; address: string; taxId: string; currency: string; timezone: string };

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
      setForm({ name: data.name, phone: data.phone ?? "", address: data.address ?? "", taxId: data.taxId ?? "", currency: data.currency, timezone: data.timezone });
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
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Error al guardar"); }
    finally { setSaving(false); }
  }

  function clearLogo() {
    if (logoPreview?.startsWith("blob:")) URL.revokeObjectURL(logoPreview);
    setLogoFile(null); setLogoPreview(null); setRemoveLogo(!!business?.logoUrl);
  }

  if (!business || !form) return error ? <div className="alert danger">{error}</div> : <LoadingState label="Cargando configuración…"/>;
  return <>
    <PageHeader eyebrow="Administración" title="Configuración del negocio" description="Estos datos, el logo y las preferencias pertenecen exclusivamente a este espacio de trabajo."/>
    <section className="settings-layout">
      <form className="panel form-grid" onSubmit={save}>
        <div className="panel-heading span-2"><div><span className="eyebrow">Perfil comercial</span><h2>Información del negocio</h2></div><Building2 size={21}/></div>
        {error && <div className="alert danger span-2">{error}</div>}{message && <div className="alert success span-2">{message}</div>}
        <div className="product-image-field span-2">
          <ProductImage src={logoPreview} name={form.name || "Negocio"} className="business-logo-preview"/>
          <div><strong>Logo del negocio</strong><p>Aparecerá en el encabezado del catálogo PDF. JPG, PNG o WebP, máximo 5 MB.</p><div><label className="button secondary image-picker"><Camera size={17}/>{logoPreview ? "Cambiar logo" : "Subir logo"}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => chooseLogo(event.target.files?.[0])}/></label>{logoPreview && <button type="button" className="button subtle danger-action" onClick={clearLogo}><Trash2 size={16}/>Eliminar logo</button>}</div></div>
        </div>
        <label className="field span-2"><span>Nombre *</span><input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required/></label>
        <label className="field"><span>Identificación tributaria</span><input value={form.taxId} onChange={(event) => setForm({ ...form, taxId: event.target.value })}/></label>
        <label className="field"><span>Teléfono</span><input value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })}/></label>
        <label className="field span-2"><span>Dirección</span><input value={form.address} onChange={(event) => setForm({ ...form, address: event.target.value })}/></label>
        <label className="field"><span>Moneda</span><select value={form.currency} onChange={(event) => setForm({ ...form, currency: event.target.value })}><option value="COP">COP · Peso colombiano</option><option value="USD">USD · Dólar</option><option value="EUR">EUR · Euro</option><option value="MXN">MXN · Peso mexicano</option></select></label>
        <label className="field"><span>Zona horaria</span><select value={form.timezone} onChange={(event) => setForm({ ...form, timezone: event.target.value })}><option value="America/Bogota">America/Bogota</option><option value="America/Mexico_City">America/Mexico_City</option><option value="America/Lima">America/Lima</option><option value="America/New_York">America/New_York</option><option value="Europe/Madrid">Europe/Madrid</option></select></label>
        <div className="form-actions span-2"><button className="button primary" disabled={saving}><Save size={17}/>{saving ? "Guardando…" : "Guardar configuración"}</button></div>
      </form>
      <CredentialsSettings/>
    </section>
  </>;
}
