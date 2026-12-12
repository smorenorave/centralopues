"use client";

import { Download, ExternalLink, FileText } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { fetchJson, jsonRequest } from "@/lib/client";
import { SignedPdfPreview } from "./SignedPdfPreview";

export type SignedCustomerDocument = {
  id: string; signedAt: string; expiresAt: string | null; revokedAt: string | null;
  signatureLevel: string; appointmentId: string; bondLineId: string | null;
  version: { number: number; template: { name: string; category: string } };
  product: { name: string }; professional: { name: string };
};
type Access = { canSign: boolean; canDownload: boolean };
const categories: Record<string, string> = { TREATMENT: "Consentimiento de tratamiento", PHOTO: "Autorización de fotografías", ASSESSMENT: "Valoración inicial", PRIVACY: "Protección de datos" };

function DocumentPreview({ document, patientName, onClose }: { document: SignedCustomerDocument; patientName: string; onClose: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); heading.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }); }, []);
  return <div className="signed-document-preview">
    <div className="signed-document-heading"><div><h4 ref={heading} tabIndex={-1}>Documento firmado de {patientName}</h4><p>{document.version.template.name} · {document.product.name}</p></div><button type="button" className="button secondary" onClick={onClose}>Cerrar documento</button></div>
    {document.signatureLevel === "ACKNOWLEDGEMENT" && <p>Esta copia conserva la confirmación de lectura. No contiene una firma dibujada.</p>}
    <SignedPdfPreview signatureId={document.id} documentName={document.version.template.name} signatureLevel={document.signatureLevel}/>
    <a className="button secondary" href={`/api/clinical?signatureId=${encodeURIComponent(document.id)}`} target="_blank" rel="noreferrer"><ExternalLink size={16}/>Abrir PDF en otra pestaña</a>
  </div>;
}

export function SignedCustomerDocuments({ documents, patientName, onChanged }: { documents: SignedCustomerDocument[]; patientName: string; onChanged: () => void | Promise<void> }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [access, setAccess] = useState<Access>({ canSign: false, canDownload: false });
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ id: string; text: string; error: boolean } | null>(null);
  useEffect(() => {
    let current = true;
    fetchJson<Access>("/api/clinical?view=access").then(value => { if (current) setAccess(value); }).catch(() => {});
    return () => { current = false; };
  }, []);
  async function verify(document: SignedCustomerDocument) {
    setBusy(true); setFeedback(null);
    try {
      const result = await fetchJson<{ integrityValid: boolean; verification: string }>(`/api/clinical?signatureId=${encodeURIComponent(document.id)}&verify=true`);
      setFeedback({ id: document.id, text: `${result.integrityValid ? "Integridad correcta" : "Integridad inválida"}. ${result.verification}`, error: !result.integrityValid });
    } catch (error) { setFeedback({ id: document.id, text: error instanceof Error ? error.message : "No se pudo verificar el documento.", error: true }); }
    finally { setBusy(false); }
  }
  async function revoke(document: SignedCustomerDocument) {
    const reason = prompt("Motivo de revocación (se conservará el documento firmado):");
    if (!reason) return;
    setBusy(true); setFeedback(null);
    try {
      await fetchJson("/api/clinical", jsonRequest("POST", { action: "REVOKE", signatureId: document.id, reason }));
      await onChanged();
      setFeedback({ id: document.id, text: "Revocación registrada. La copia firmada permanece disponible en el historial.", error: false });
    } catch (error) { setFeedback({ id: document.id, text: error instanceof Error ? error.message : "No se pudo registrar la revocación.", error: true }); }
    finally { setBusy(false); }
  }
  return <section className="signed-documents" aria-label="Documentos firmados del paciente">
    <h3>Documentos firmados</h3>
    <p>Consulta las copias completas que el paciente ha firmado o confirmado.</p>
    {!documents.length && <p className="note-box">No hay documentos firmados en esta página del historial.</p>}
    {documents.map(document => {
      const selected = selectedId === document.id;
      const status = document.revokedAt ? "Revocado · copia conservada" : document.expiresAt && new Date(document.expiresAt) <= new Date() ? "Vencido · copia conservada" : document.signatureLevel === "ACKNOWLEDGEMENT" ? "Lectura confirmada" : "Firmado";
      return <article className="signed-document-card" key={document.id}>
        <div className="signed-document-heading"><div><h4>{document.version.template.name} · versión {document.version.number}</h4><p>{document.product.name} · {document.bondLineId ? "Servicio de bono" : "Servicio independiente"}</p></div><span className="tag">{status}</span></div>
        <dl className="signed-document-metadata"><div><dt>Fecha de firma</dt><dd>{new Date(document.signedAt).toLocaleString("es-ES")}</dd></div><div><dt>Profesional</dt><dd>{document.professional.name}</dd></div><div><dt>Documento</dt><dd>{categories[document.version.template.category] ?? document.version.template.category}</dd></div></dl>
        <div className="page-button-group"><button type="button" className="button primary" aria-expanded={selected} onClick={() => setSelectedId(selected ? null : document.id)}><FileText size={18}/>{selected ? "Ocultar documento" : "Ver documento firmado"}</button>{access.canDownload && <a className="button secondary" href={`/api/clinical?signatureId=${encodeURIComponent(document.id)}&download=true`}><Download size={16}/>Descargar PDF firmado</a>}</div>
        {selected && <DocumentPreview document={document} patientName={patientName} onClose={() => setSelectedId(null)}/>}
        <details className="ui-secondary-details"><summary>Más opciones del documento</summary><div className="page-button-group"><a className="button secondary" href={`/citas?appointmentId=${encodeURIComponent(document.appointmentId)}`}>Consultar cita</a><button type="button" className="button secondary" disabled={busy} onClick={() => void verify(document)}>Verificar firma</button>{access.canSign && !document.revokedAt && <button type="button" className="button secondary" disabled={busy} onClick={() => void revoke(document)}>Registrar revocación</button>}</div></details>
        {feedback?.id === document.id && <p role={feedback.error ? "alert" : "status"} className={feedback.error ? "alert danger" : "note-box"}>{feedback.text}</p>}
      </article>;
    })}
  </section>;
}
