"use client";
import { ClinicalRetentionPolicy, CustomerRetention } from "./ClinicalRetention";
import { RequirementsEditor } from "./ServiceDocumentEditor";
import { useBusinessPreferences } from "./BusinessPreferences";
import { ClinicalPhotos } from "./ClinicalPhotos";
import { SignedCustomerDocuments, type SignedCustomerDocument } from "./SignedCustomerDocuments";
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { fetchJson, jsonRequest } from "@/lib/client";

export type Requirement = { templateId: string; versionId: string; requiresSignature: boolean; signatureLevel: string; everySession: boolean; validDays: number | null };
type Template = { id: string; name: string; category: string; active: boolean; versions: { id: string; number: number }[] };
type Bank = { templates: Template[]; services: { id: string; name: string; documentRequirements: Requirement[] }[]; users: { id: string; name: string }[]; access: { userId: string; canRead: boolean; canWrite: boolean; canSign: boolean; canDownload: boolean }[] };
const post = (data: unknown) => fetchJson("/api/clinical", jsonRequest("POST", data));
const message = (e: unknown) => e instanceof Error ? e.message : "No se pudo completar la operación";
const labels: Record<string, string> = { SIGNED: "Completo", PENDING: "Pendiente", EXPIRED: "Vencido", REVOKED: "Revocado", RENEWAL: "Requiere renovación", INACTIVE: "Plantilla inactiva" };

export { RequirementsEditor } from "./ServiceDocumentEditor";

export function DocumentBank() {
  const [bank, setBank] = useState<Bank | null>(null), [error, setError] = useState(""), [busy,setBusy] = useState(false), [serviceId,setServiceId] = useState(""), [requirements,setRequirements] = useState<Requirement[]>([]);
  const load = useCallback(async () => { setBank(await fetchJson<Bank>("/api/clinical?view=bank")); }, []);
  useEffect(() => { load().catch(e => setError(message(e))); }, [load]);
  async function run(fn: () => Promise<unknown>) { setBusy(true); setError(""); try { await fn(); await load(); } catch(e) { setError(message(e)); } finally { setBusy(false); } }
  return <><h1>Banco de Documentos y Consentimientos</h1><p>Versiones inmutables y requisitos por servicio. Publicar una nueva versión solicita renovación en los servicios asociados.</p>{error && <div className="alert danger" role="alert">{error}</div>}<form className="form-grid" onSubmit={e => { e.preventDefault(); const data = new FormData(e.currentTarget); void run(() => fetchJson("/api/clinical", { method: "POST", body: data })); }}><label className="field"><span>Nombre</span><input name="name" required maxLength={150}/></label><label className="field"><span>Categoría</span><select name="category"><option value="TREATMENT">Consentimiento de tratamiento</option><option value="PHOTO">Autorización de fotografías</option><option value="ASSESSMENT">Valoración inicial</option><option value="PRIVACY">Protección de datos</option></select></label><label className="field"><span>Documento PDF (máximo 10 MB)</span><input name="file" type="file" accept="application/pdf" required/></label><label className="field"><span>Crear documento o nueva versión</span><select name="templateId"><option value="">Nuevo documento</option>{bank?.templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label><button className="button primary" disabled={busy}>Publicar PDF</button></form>
  {bank?.templates.map(t => <article className="agenda-bond" key={t.id}><h3>{t.name} · {t.active ? "Activo" : "Inactivo"}</h3><p>{t.category}</p>{t.versions.map(v => <a style={{ marginRight: 16 }} target="_blank" rel="noreferrer" key={v.id} href={`/api/clinical?versionId=${v.id}`}>Ver PDF v{v.number}</a>)}<button className="button secondary" disabled={busy} onClick={() => void run(() => post({ action: "ACTIVE", templateId: t.id, active: !t.active }))}>{t.active ? "Desactivar" : "Activar"}</button></article>)}
  <h2>Requisitos por servicio</h2><select aria-label="Servicio" value={serviceId} onChange={e => { setServiceId(e.target.value); setRequirements(bank?.services.find(s => s.id === e.target.value)?.documentRequirements ?? []); }}><option value="">Seleccionar servicio</option>{bank?.services.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select>{serviceId && <><RequirementsEditor key={`${serviceId}-${bank?.templates.map(t=>t.versions[0]?.id).join()}`} value={requirements} onChange={setRequirements}/><button className="button primary" disabled={busy || requirements.some(r=>!r.templateId||!r.versionId||(r.requiresSignature&&r.signatureLevel!=="SIMPLE"))} onClick={() => void run(() => post({ action: "REQUIREMENTS", productId: serviceId, requirements }))}>Guardar requisitos</button></>}
  <ClinicalRetentionPolicy/><h2 id="acceso-clinico">Acceso a datos clínicos</h2><p>Concede acceso únicamente al personal autorizado para su función. Administración no obtiene acceso clínico automáticamente.</p>{bank?.users.map(u => { const access = bank.access.find(a => a.userId === u.id) ?? { userId: u.id, canRead: false, canWrite: false, canSign: false, canDownload: false }; return <article className="agenda-bond" key={u.id}><strong>{u.name}</strong>{([['canRead','Consultar'],['canWrite','Registrar atención'],['canSign','Recoger firmas'],['canDownload','Descargar']] as const).map(([key,label]) => <label style={{ marginLeft: 16 }} key={key}><input disabled={busy} type="checkbox" checked={access[key]} onChange={e => void run(() => post({ ...access, action: "ACCESS", [key]: e.target.checked }))}/>{label}</label>)}</article>; })}</>;
}

type DocumentState = { requirementId: string; versionId: string; number: number; name: string; status: string; requiresSignature: boolean; signatureLevel: string; signatureId: string | null };
type AppointmentState = { appointment: { customerId: string; status: string }; clinicalRevision: number; challenge: string; challengeMac: string; complete: boolean; items: { id: string; name: string; complete: boolean; procedure: { id: string; completedAt: string | null } | null; documents: DocumentState[] }[] };
export type ConsentStartHandle = { start: () => Promise<void> };
export function AppointmentConsents({ appointmentId, customerName, onChanged, startRef, onStartReady }: { appointmentId: string; customerName: string; onChanged: () => void; startRef?: Ref<ConsentStartHandle>; onStartReady?: () => Promise<void> }) {
  const [state,setState] = useState<AppointmentState | null>(null), [error,setError] = useState(""), [busy,setBusy] = useState(false), [review,setReview] = useState<{ itemId: string; document: DocumentState } | null>(null), [understood,setUnderstood] = useState(false), [identity,setIdentity] = useState(false), [signer,setSigner] = useState(customerName), [drawn,setDrawn] = useState(false), [notes,setNotes] = useState<Record<string,string>>({});
  const { role } = useBusinessPreferences();
  const [access,setAccess] = useState<{canRead:boolean;canWrite:boolean;canSign:boolean}|null>(null);
  const [loading,setLoading] = useState(true);
  const pendingStart = useRef<string | null | undefined>(undefined);
  const reviewPanel = useRef<HTMLDivElement>(null);
  const operation = useRef(false);
  const canvas = useRef<HTMLCanvasElement>(null), drawing = useRef(false);
  const load = useCallback(async () => {
    setLoading(true); setError(""); setState(null); setAccess(null);
    try {
      const permissions = await fetchJson<{canRead:boolean;canWrite:boolean;canSign:boolean}>("/api/clinical?view=access");
      setAccess(permissions);
      if (permissions.canRead) {
        const next = await fetchJson<AppointmentState>(`/api/clinical?appointmentId=${appointmentId}`);
        setState(next);
        return { next, permissions };
      }
      return { next: null, permissions };
    } finally { setLoading(false); }
  }, [appointmentId]);
  useEffect(() => { load().catch(e=>setError(message(e))); }, [load]);
  function openReview(itemId: string, document: DocumentState) {
    setReview({ itemId, document }); setUnderstood(false); setIdentity(false); setDrawn(false); setSigner(customerName);
    canvas.current?.getContext('2d')?.clearRect(0, 0, 600, 200);
  }
  useEffect(() => { if (review) reviewPanel.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, [review]);
  async function continueStart(result: Awaited<ReturnType<typeof load>>) {
    const target = pendingStart.current;
    if (target === undefined) return;
    if (!result.permissions.canRead) {
      pendingStart.current = undefined;
      if (target === null && onStartReady) { await onStartReady(); await load(); return; }
      throw new Error("Necesitas permiso para consultar los documentos del servicio.");
    }
    const current = result.next!;
    // Starting any service changes the whole appointment to IN_PROGRESS.
    // Review every pending document before requesting that transition.
    const items = current.items;
    for (const item of items) {
      const document = item.documents.find(d => d.status !== 'SIGNED');
      if (document) {
        if (document.status === 'INACTIVE') throw new Error('Hay un documento inactivo requerido por esta cita. Administración debe actualizarlo en el servicio antes de iniciar.');
        if (!result.permissions.canSign) throw new Error("Necesitas permiso para recoger la firma del cliente antes de iniciar.");
        openReview(item.id, document);
        return;
      }
    }
    pendingStart.current = undefined;
    if (target === null) { await onStartReady?.(); await load(); }
    else { await post({ action: 'START', appointmentId, itemId: target }); await load(); onChanged(); }
  }
  async function begin(itemId: string | null) {
    if (operation.current) return;
    operation.current = true; setBusy(true); setError(""); setReview(null); pendingStart.current = itemId;
    try { await continueStart(await load()); }
    catch(e) { pendingStart.current = undefined; setError(message(e)); }
    finally { operation.current = false; setBusy(false); }
  }
  useImperativeHandle(startRef, () => ({ start: () => begin(null) }));
  async function run(data: { action: string; [key: string]: unknown }) {
    if (operation.current) return;
    operation.current = true; setBusy(true); setError("");
    try { await post(data); setReview(null); const result = await load(); onChanged(); if (data.action === 'SIGN') await continueStart(result); }
    catch(e) { setError(message(e)); }
    finally { operation.current = false; setBusy(false); }
  }
  return <section aria-label="Documentos y procedimientos"><h3>Documentos y procedimientos</h3>{loading && <p role="status">Comprobando documentación…</p>}{!loading && access && !access.canRead && <div className="agenda-bond"><p>Puedes agendar y reprogramar la cita. Para consultar documentos clínicos y recoger firmas necesitas los permisos correspondientes.</p>{role === "ADMIN" ? <p><a className="button secondary" href="/documentos#acceso-clinico">Configurar acceso clínico</a><small className="block">En tu usuario, activa Consultar y los permisos que correspondan a tu función: Recoger firmas o Registrar atención.</small></p> : <p>Solicita a la administración del centro que revise tus permisos clínicos.</p>}<button type="button" className="button secondary" onClick={()=>void load().catch(e=>setError(message(e)))}>Volver a comprobar permisos</button></div>}{error && <p className="alert danger" role="alert">{error} <button type="button" className="button secondary" onClick={()=>void load().catch(e=>setError(message(e)))}>Reintentar</button></p>}{state && <><p style={{ color: state.complete ? '#147342' : state.items.some(i=>i.documents.some(d=>d.requiresSignature&&d.status!=='SIGNED')) ? '#b42318' : '#926400' }}>{state.complete ? '● Requisitos completos' : '● Atención bloqueada: hay documentos pendientes de firma o confirmación'}</p>{state.items.map(i => <article className="agenda-bond" key={i.id}><strong>{i.name}</strong>{!i.documents.length && <p>No requiere documentos.</p>}{i.documents.map(d => <p key={d.requirementId}>{d.name} · v{d.number} · {labels[d.status] ?? d.status} {d.status !== "SIGNED" ? (["SCHEDULED","PAUSED","IN_PROGRESS"].includes(state.appointment.status) && <button type="button" className="button secondary" disabled={busy || !access?.canSign} title={!access?.canSign ? "Necesitas permiso para recoger firmas" : undefined} onClick={() => { pendingStart.current = undefined; openReview(i.id, d); }}>Revisar y firmar consentimiento</button>) : <a target="_blank" rel="noreferrer" href={`/api/clinical?signatureId=${d.signatureId}`}>Ver documento</a>}</p>)}{!i.procedure && ['SCHEDULED','PAUSED','IN_PROGRESS'].includes(state.appointment.status) && <button className="button primary" disabled={busy || !access?.canWrite} onClick={() => void begin(i.id)}>{state.complete ? "Iniciar servicio" : "Revisar documentos e iniciar servicio"}</button>}{i.procedure && !i.procedure.completedAt && ["IN_PROGRESS","PAUSED"].includes(state.appointment.status) && access?.canWrite && <><label className="field"><span>Observaciones del procedimiento</span><textarea value={notes[i.id] ?? ""} onChange={e=>setNotes({...notes,[i.id]:e.target.value})}/></label><button className="button secondary" disabled={busy} onClick={() => void run({ action: "FINISH", appointmentId, itemId: i.id, notes: notes[i.id] ?? "" })}>Registrar y finalizar procedimiento</button></>}{i.procedure?.completedAt && <p>Procedimiento finalizado.</p>}</article>)}</>}
  {review && state && <div ref={reviewPanel} className="agenda-bond"><p role="status">{pendingStart.current !== undefined ? "La atención todavía no ha iniciado. Completa los documentos pendientes para continuar." : "Revisa el documento y conserva tu aceptación."}</p><p><strong>Servicio: {state.items.find(i=>i.id===review.itemId)?.name}</strong></p><h3>{review.document.name}</h3><a target="_blank" rel="noreferrer" href={`/api/clinical?versionId=${review.document.versionId}`}>Abrir documento completo en otra pestaña</a><iframe title="Documento completo para revisión" src={`/api/clinical?versionId=${review.document.versionId}`} style={{ width: '100%', height: 520, border: '1px solid #ccc' }}/><label className="field"><span>Nombre completo del firmante</span><input value={signer} onChange={e=>setSigner(e.target.value)}/></label><p><label><input type="checkbox" checked={understood} onChange={e=>setUnderstood(e.target.checked)}/> He leído y comprendido el documento completo, he podido formular preguntas y acepto voluntariamente.</label></p><p><label><input type="checkbox" checked={identity} onChange={e=>setIdentity(e.target.checked)}/> El profesional confirma la identidad del cliente presente.</label></p>{review.document.requiresSignature && <><p>Firma electrónica simple presencial. Dibuja tu firma con ratón, lápiz o dedo.</p><canvas ref={canvas} aria-label="Área de firma" width={600} height={200} style={{ width:'100%', maxWidth:600, height:200, border:'1px solid #555', background:'white', touchAction:'none' }} onPointerDown={e=>{ e.currentTarget.setPointerCapture(e.pointerId); drawing.current=true; const r=e.currentTarget.getBoundingClientRect(), c=e.currentTarget.getContext('2d')!; c.beginPath(); c.moveTo((e.clientX-r.left)*600/r.width,(e.clientY-r.top)*200/r.height); }} onPointerMove={e=>{ if(!drawing.current)return; const r=e.currentTarget.getBoundingClientRect(),c=e.currentTarget.getContext('2d')!; c.lineWidth=2; c.lineTo((e.clientX-r.left)*600/r.width,(e.clientY-r.top)*200/r.height); c.stroke(); setDrawn(true); }} onPointerUp={()=>{drawing.current=false;}} onPointerCancel={()=>{drawing.current=false;}}/><button className="button secondary" onClick={()=>{canvas.current?.getContext('2d')?.clearRect(0,0,600,200);setDrawn(false);}}>Borrar firma</button></>}{!['SIMPLE','ACKNOWLEDGEMENT'].includes(review.document.signatureLevel) && <p role="alert">El nivel configurado requiere un proveedor externo de firma. La firma táctil no habilita este documento.</p>}<div className="form-actions"><button className="button secondary" disabled={busy} onClick={()=>{pendingStart.current=undefined;setReview(null);}}>Cancelar</button><button className="button primary" disabled={busy || !understood || !identity || (review.document.requiresSignature && !drawn) || !['SIMPLE','ACKNOWLEDGEMENT'].includes(review.document.signatureLevel)} onClick={()=>void run({ action:'SIGN', appointmentId, itemId:review.itemId, requirementId:review.document.requirementId, versionId:review.document.versionId, clinicalRevision:state.clinicalRevision, signerName:signer, identityChecked:true, understood:true, signaturePng:canvas.current?.toDataURL('image/png'), challenge:state.challenge, challengeMac:state.challengeMac })}>{pendingStart.current !== undefined ? "Guardar firma y continuar" : "Confirmar y conservar documento"}</button></div></div>}</section>;
}

type Profile = { revision:number; antecedents:string; allergies:string; contraindications:string; observations:string };
type ClinicalHistory = { contractedServices:{id:string;productName:string;quantity:string;sale:{number:string;soldAt:string}}[]; totalPages:number; pending:{requirementId:string;appointmentId:string;name:string;service:string;status:string}[]; bonds:{id:string;name:string;complete:boolean;lines:{id:string;name:string;documents:{name:string;status:string}[]}[]}[]; customer:{name:string}; profile:Profile; signatures:SignedCustomerDocument[]; procedures:{id:string;appointmentId:string;startedAt:string;completedAt:string|null;notes:string;product:{name:string};professional:{name:string};uses:{signatureId:string}[]}[] };
export function CustomerClinicalHistory({ customerId }: { customerId:string }) {
  const [page,setPage]=useState(0);
  const [loaded,setLoaded]=useState<{scope:string;data:ClinicalHistory}|null>(null),[profile,setProfile]=useState<Profile|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [loading,setLoading]=useState(true);
  const scope = `${customerId}:${page}`;
  const activeScope = useRef<string|null>(null);
  const request = useRef<{id:number;controller:AbortController|null}>({id:0,controller:null});
  const data = !loading && loaded?.scope === scope ? loaded.data : null;
  const load=useCallback(async()=>{
    // A completed mutation from an old page must not replace the currently open history.
    if(activeScope.current!==scope)return;
    request.current.controller?.abort();
    const controller=new AbortController(), requestId=++request.current.id;
    request.current.controller=controller;
    setLoading(true);setError('');
    const isCurrent=()=>activeScope.current===scope&&request.current.id===requestId&&!controller.signal.aborted;
    try {
      const d=await fetchJson<ClinicalHistory>(`/api/clinical?customerId=${encodeURIComponent(customerId)}&page=${page}`,{signal:controller.signal,cache:'no-store'});
      if(isCurrent()){setLoaded({scope,data:d});setProfile(d.profile);}
    } catch(e) {
      if(isCurrent()){setLoaded(null);setProfile(null);setError(message(e));}
    } finally {
      if(isCurrent()){request.current.controller=null;setLoading(false);}
    }
  },[customerId,page,scope]);
  useEffect(()=>{
    activeScope.current=scope;void load();
    const pending=request.current;
    return()=>{activeScope.current=null;pending.id++;pending.controller?.abort();pending.controller=null;};
  },[load,scope]);
  return <section><h2>Ficha clínico-estética</h2>{loading&&<p role="status">Cargando historial clínico…</p>}{error&&<div className="alert danger" role="alert"><p>{error}</p><button type="button" className="button secondary" onClick={()=>void load()}>Reintentar</button></div>}{data&&profile&&<><SignedCustomerDocuments key={`${customerId}-${page}`} documents={data.signatures} patientName={data.customer.name} onChanged={load}/>{data.totalPages>1&&<div className="form-actions"><button className="button secondary" disabled={page===0} onClick={()=>setPage(page-1)}>Historial más reciente</button><span>Página {page+1} de {data.totalPages}</span><button className="button secondary" disabled={page+1>=data.totalPages} onClick={()=>setPage(page+1)}>Historial anterior</button></div>}<CustomerRetention customerId={customerId} onPurged={()=>void load()}/><h3>Antecedentes relevantes</h3><p>Registra únicamente información necesaria para los tratamientos. Guardar cambios requiere renovar los consentimientos aplicables.</p>{([['antecedents','Antecedentes'],['allergies','Alergias'],['contraindications','Contraindicaciones'],['observations','Observaciones']] as const).map(([key,label])=><label className="field" key={key}><span>{label}</span><textarea maxLength={10000} value={profile[key]} onChange={e=>setProfile({...profile,[key]:e.target.value})}/></label>)}<button className="button primary" disabled={busy} onClick={async()=>{setBusy(true);try{await post({...profile,action:'PROFILE',customerId});await load();}catch(e){setError(message(e));}finally{setBusy(false);}}}>Guardar antecedentes</button><h3>Servicios individuales contratados</h3>{data.contractedServices.length?data.contractedServices.map(s=><p key={s.id}>{s.productName} · {s.quantity} unidad(es) · Venta {s.sale.number} · {new Date(s.sale.soldAt).toLocaleDateString('es-ES')}</p>):<p>Sin servicios individuales en esta página.</p>}<h3>Historial de procedimientos</h3>{!data.procedures.length&&<p>No hay procedimientos registrados.</p>}{data.procedures.map(p=><article className="agenda-bond" key={p.id}><strong>{p.product.name}</strong><p>{new Date(p.startedAt).toLocaleString('es-ES')} · {p.professional.name} · {p.completedAt?'Finalizado':'Iniciado'}</p><p style={{whiteSpace:'pre-wrap'}}>{p.notes}</p><a href={`/citas?appointmentId=${p.appointmentId}`}>Consultar cita</a>{p.uses.map(u=><p key={u.signatureId}><a target="_blank" rel="noreferrer" href={`/api/clinical?signatureId=${u.signatureId}`}>Documento utilizado</a></p>)}</article>)}<ClinicalPhotos customerId={customerId} procedures={data.procedures}/><h3>Estado documental de los bonos</h3>{data.bonds.map(b=><article className="agenda-bond" key={b.id}><strong>{b.name} · {b.complete?'Documentación completa':'Requisitos pendientes'}</strong>{b.lines.map(l=><p key={l.id}>{l.name}: {l.documents.length?l.documents.map(d=>d.name+' — '+(d.status==='PER_SESSION'?'Firma en cada sesión':labels[d.status]??d.status)).join('; '):'No requiere documentos'}</p>)}</article>)}<h3>Documentos pendientes</h3>{data.pending.map((d,i)=><p key={i}>{d.service} · {d.name} · {labels[d.status]??d.status} · <a href={'/citas?appointmentId='+d.appointmentId}>Revisar en la cita</a></p>)}</>}</section>;
}
