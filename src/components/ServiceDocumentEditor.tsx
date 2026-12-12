"use client";
import { useCallback, useEffect, useState } from "react";
import { fetchJson } from "@/lib/client";
import type { Requirement } from "./ClinicalDocuments";

type Template = { id:string; name:string; active:boolean; versions:{id:string;number:number}[] };
const blank = (): Requirement => ({templateId:"",versionId:"",requiresSignature:true,signatureLevel:"SIMPLE",everySession:false,validDays:null});

export function RequirementsEditor({value,onChange}:{value:Requirement[];onChange:(value:Requirement[])=>void}) {
  const [templates,setTemplates]=useState<Template[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState("");
  const [name,setName]=useState(""),[file,setFile]=useState<File|null>(null),[category,setCategory]=useState("TREATMENT"),[uploading,setUploading]=useState(false),[notice,setNotice]=useState("");
  const load=useCallback(async()=>{
    setLoading(true);setError("");
    try { const bank=await fetchJson<{templates:Template[]}>("/api/clinical?view=bank");setTemplates(bank.templates);return bank.templates; }
    catch(e){setError(e instanceof Error?e.message:"No se pudieron cargar los documentos.");throw e;}
    finally{setLoading(false);}
  },[]);
  useEffect(()=>{void load().catch(()=>{});},[load]);
  const available=templates.filter(t=>t.active&&t.versions.length);
  function change(index:number,patch:Partial<Requirement>){onChange(value.map((r,i)=>i===index?{...r,...patch}:r));}
  async function upload(){
    if(!file||!name.trim())return;
    setUploading(true);setError("");setNotice("");
    try {
      const data=new FormData();data.set("name",name.trim());data.set("category",category);data.set("file",file);
      const saved=await fetchJson<{id:string}>("/api/clinical",{method:"POST",body:data});
      const updated=await load(),template=updated.find(t=>t.versions.some(v=>v.id===saved.id));
      if(!template)throw new Error("PDF subido. Actualiza la lista para seleccionarlo.");
      const requirement={...blank(),templateId:template.id,versionId:saved.id};
      const emptyIndex=value.findIndex(r=>!r.templateId);
      onChange(emptyIndex>=0?value.map((r,i)=>i===emptyIndex?requirement:r):[...value,requirement]);
      setNotice("PDF subido y seleccionado. Guarda el servicio para confirmar la asociación.");setName("");setFile(null);
    }catch(e){setError(e instanceof Error?e.message:"No se pudo subir el PDF.");}
    finally{setUploading(false);}
  }
  return <section className="span-2">
    <h3>Documentos y consentimientos del servicio</h3>
    <p>Marca la casilla para subir el PDF del servicio. Al iniciar, el cliente revisa y firma una copia; la plantilla original se conserva.</p>
    <label><input type="checkbox" disabled={uploading} checked={value.length>0} onChange={e=>onChange(e.target.checked?[blank()]:[])}/> Este servicio utiliza documentación</label>
    {loading&&<p role="status">Cargando documentos del banco…</p>}
    {error&&<div className="alert danger" role="alert">{error} <button type="button" className="button secondary" onClick={()=>void load().catch(()=>{})}>Reintentar</button></div>}
    {value.map((r,i)=><div className="agenda-bond form-grid" key={i}>
      <label className="field span-2"><span>Documento obligatorio del banco</span><select required disabled={loading||uploading} value={r.templateId} onChange={e=>{const t=available.find(t=>t.id===e.target.value);change(i,{templateId:t?.id??"",versionId:t?.versions[0].id??""});}}>
        <option value="">Seleccionar documento subido…</option>
        {r.templateId&&!available.some(t=>t.id===r.templateId)&&<option value={r.templateId} disabled>Documento inactivo o no disponible: selecciona otro</option>}
        {available.map(t=><option key={t.id} value={t.id} disabled={value.some((other,j)=>j!==i&&other.templateId===t.id)}>{t.name} · versión {t.versions[0].number}</option>)}
      </select></label>
      {!loading&&!available.length&&<p className="span-2">Todavía no hay documentos activos. Puedes subir un PDF aquí mismo.</p>}
      {r.versionId&&<a className="span-2" target="_blank" rel="noreferrer" href={`/api/clinical?versionId=${r.versionId}`}>Ver documento seleccionado</a>}
      <p className="span-2">En los bonos, el cliente firma una sola vez por servicio y la firma se reutiliza en las siguientes sesiones del mismo bono mientras siga vigente. Un bono nuevo o un servicio independiente en otra cita requiere una firma nueva.</p>
      <label className="field"><span>Vigencia en días (opcional)</span><input type="number" min={1} max={3650} value={r.validDays??""} onChange={e=>change(i,{validDays:e.target.value?Number(e.target.value):null})}/></label>
      <label className="field"><span>Firma requerida</span><select required value={r.requiresSignature?(r.signatureLevel==="SIMPLE"?"SIMPLE":""):"ACKNOWLEDGEMENT"} onChange={e=>change(i,{requiresSignature:e.target.value!=="ACKNOWLEDGEMENT",signatureLevel:e.target.value==="ACKNOWLEDGEMENT"?"SIMPLE":e.target.value})}><option value="SIMPLE">Firma simple presencial</option><option value="ACKNOWLEDGEMENT">Solo confirmación de lectura</option>{r.requiresSignature&&r.signatureLevel!=="SIMPLE"&&<option value="" disabled>Selecciona una modalidad disponible</option>}</select></label>
      {r.requiresSignature&&r.signatureLevel!=="SIMPLE"&&<p className="span-2" role="alert">Este requisito tenía una modalidad que ya no está disponible. Selecciona firma simple o confirmación de lectura y guarda los cambios.</p>}
      <button type="button" className="button secondary" onClick={()=>onChange(value.filter((_,j)=>j!==i))}>Quitar documento</button>
    </div>)}
    {value.length>0&&<button type="button" className="button secondary" disabled={uploading||value.some(r=>!r.templateId)} onClick={()=>onChange([...value,blank()])}>Añadir otro documento</button>}
    {value.length>0&&<details open className="ui-secondary-details"><summary>Subir un nuevo PDF y asociarlo a este servicio</summary><div className="form-grid">
      <label className="field"><span>Nombre del nuevo documento</span><input maxLength={150} value={name} onChange={e=>setName(e.target.value)}/></label>
      <label className="field"><span>Categoría del nuevo documento</span><select value={category} onChange={e=>setCategory(e.target.value)}><option value="TREATMENT">Consentimiento de tratamiento</option><option value="PHOTO">Autorización de fotografías</option><option value="ASSESSMENT">Valoración inicial</option><option value="PRIVACY">Protección de datos</option></select></label>
      <label className="field span-2"><span>PDF (máximo 10 MB)</span><input type="file" accept="application/pdf" onChange={e=>setFile(e.target.files?.[0]??null)}/></label>
      <button type="button" className="button secondary" disabled={uploading||name.trim().length<2||!file} onClick={()=>void upload()}>{uploading?"Subiendo…":"Subir y seleccionar PDF"}</button>
    </div></details>}
    <button type="button" className="button secondary" disabled={loading||uploading} onClick={()=>void load().catch(()=>{})}>Actualizar lista de documentos</button>
    {notice&&<p role="status">{notice}</p>}
    <p className="muted">Guarda el servicio para aplicar los documentos seleccionados. El Banco de Documentos conserva las plantillas y sus versiones.</p>
  </section>;
}
