"use client";

import { useCallback, useEffect, useState } from "react";
import { Ban, Clipboard, Eye, KeyRound, RefreshCw, RotateCcw } from "lucide-react";
import { fetchJson, jsonRequest } from "@/lib/client";
import { LoadingState } from "@/components/LoadingState";
import { Modal } from "@/components/Modal";

type Recovery = {
  id: string;
  business: { id: string; name: string; phone: string | null } | null;
  user: { id: string; name: string; email: string; phone: string | null } | null;
  code: string | null;
  status: string;
  statusLabel: string;
  generatedAt: string | null;
  expiresAt: string | null;
  usedAt: string | null;
  cancelledAt: string | null;
  failedAttempts: number;
  lockedUntil: string | null;
  createdAt: string;
};

const dateTime = (value: string | null) => value ? new Date(value).toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" }) : "—";
const statusClass = (status: string) => status === "CODE_GENERATED" ? "active" : status === "USED" ? "active" : status === "PENDING" ? "pending" : "suspended";

export function AdminPasswordRecovery() {
  const [requests, setRequests] = useState<Recovery[]>([]);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [selected, setSelected] = useState<Recovery | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Recovery | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try { setRequests(await fetchJson<Recovery[]>("/api/admin/password-recovery")); }
    catch (caught) { setError(caught instanceof Error ? caught.message : "No fue posible consultar las solicitudes."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function copyCode(recovery: Recovery) {
    if (!recovery.code) return;
    try { await navigator.clipboard.writeText(recovery.code); setMessage(`Código de ${recovery.user?.name ?? "la solicitud"} copiado.`); setError(""); }
    catch { setError("No fue posible copiar el código. Selecciónalo manualmente en Ver solicitud."); }
  }

  async function act(recovery: Recovery, action: "CANCEL" | "REGENERATE") {
    setWorking(true); setError(""); setMessage("");
    try {
      const updated = await fetchJson<Recovery>(`/api/admin/password-recovery/${recovery.id}`, jsonRequest("PATCH", { action }));
      setRequests((current) => current.map((item) => item.id === updated.id ? updated : item));
      if (selected?.id === updated.id) setSelected(updated);
      setCancelTarget(null);
      setMessage(action === "CANCEL" ? "Solicitud cancelada correctamente." : "Se generó un nuevo código y el anterior quedó invalidado.");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "No fue posible actualizar la solicitud."); }
    finally { setWorking(false); }
  }

  return <>
    <header className="admin-page-header"><div><span className="eyebrow">Seguridad de acceso</span><h1>Solicitudes de recuperación</h1><p>Consulta y administra los códigos que luego puedes compartir por WhatsApp, llamada u otro medio acordado.</p></div><button className="button secondary" onClick={() => void load()}><RefreshCw size={16}/>Actualizar</button></header>
    {error && <div className="alert danger">{error}</div>}{message && <div className="alert success">{message}</div>}
    {loading ? <LoadingState label="Consultando solicitudes…"/> : requests.length ? <div className="data-surface"><table className="data-table"><thead><tr><th>Negocio y usuario</th><th>Contacto</th><th>Solicitud</th><th>Código</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>{requests.map((recovery) => <tr key={recovery.id}>
      <td data-label="Negocio y usuario"><strong>{recovery.business?.name ?? "—"}</strong><small className="block">{recovery.user?.name ?? "—"}</small></td>
      <td data-label="Contacto"><span>{recovery.user?.email ?? "—"}</span><small className="block">{recovery.user?.phone ?? recovery.business?.phone ?? "Sin teléfono"}</small></td>
      <td data-label="Solicitud"><span>{dateTime(recovery.createdAt)}</span><small className="block">Vence: {dateTime(recovery.expiresAt)}</small></td>
      <td data-label="Código"><strong className="recovery-code">{recovery.code ?? "No disponible"}</strong></td>
      <td data-label="Estado"><span className={`status-pill ${statusClass(recovery.status)}`}>{recovery.statusLabel}</span></td>
      <td className="row-actions"><button title="Ver solicitud" onClick={() => setSelected(recovery)}><Eye size={17}/></button>{recovery.code && <button title="Copiar código" onClick={() => void copyCode(recovery)}><Clipboard size={17}/></button>}{recovery.status !== "USED" && <button title="Generar nuevo código" onClick={() => void act(recovery, "REGENERATE")}><RotateCcw size={17}/></button>}{!(["USED", "CANCELLED"].includes(recovery.status)) && <button title="Cancelar solicitud" onClick={() => setCancelTarget(recovery)}><Ban size={17}/></button>}</td>
    </tr>)}</tbody></table></div> : <section className="panel admin-empty-events"><KeyRound size={34}/><strong>No hay solicitudes de recuperación</strong><p>Las solicitudes de los usuarios aparecerán aquí automáticamente.</p></section>}

    <Modal open={!!selected} onClose={() => setSelected(null)} title="Detalle de la solicitud" size="wide">{selected && <div className="recovery-detail"><div><span>Negocio</span><strong>{selected.business?.name ?? "—"}</strong></div><div><span>Usuario</span><strong>{selected.user?.name ?? "—"}</strong></div><div><span>Correo registrado</span><strong>{selected.user?.email ?? "—"}</strong></div><div><span>Teléfono</span><strong>{selected.user?.phone ?? selected.business?.phone ?? "—"}</strong></div><div><span>Solicitada</span><strong>{dateTime(selected.createdAt)}</strong></div><div><span>Estado</span><strong>{selected.statusLabel}</strong></div><div><span>Código de recuperación</span><strong className="recovery-code large">{selected.code ?? "No disponible"}</strong></div><div><span>Vencimiento</span><strong>{dateTime(selected.expiresAt)}</strong></div><div><span>Intentos fallidos</span><strong>{selected.failedAttempts}</strong></div><div><span>Bloqueado hasta</span><strong>{dateTime(selected.lockedUntil)}</strong></div><div><span>Utilizado</span><strong>{dateTime(selected.usedAt)}</strong></div><div className="form-actions span-2"><button className="button secondary" onClick={() => setSelected(null)}>Cerrar</button>{selected.code && <button className="button secondary" onClick={() => void copyCode(selected)}><Clipboard size={16}/>Copiar código</button>}{selected.status !== "USED" && <button className="button primary" disabled={working} onClick={() => void act(selected, "REGENERATE")}><RotateCcw size={16}/>Generar nuevo código</button>}</div></div>}</Modal>

    <Modal open={!!cancelTarget} onClose={() => !working && setCancelTarget(null)} title="Cancelar solicitud" description={cancelTarget ? `Se invalidará el código de recuperación de ${cancelTarget.user?.name ?? "este usuario"}.` : undefined}><div className="form-actions"><button className="button secondary" disabled={working} onClick={() => setCancelTarget(null)}>Volver</button><button className="button danger" disabled={working} onClick={() => cancelTarget && void act(cancelTarget, "CANCEL")}>{working ? "Cancelando…" : "Sí, cancelar solicitud"}</button></div></Modal>
  </>;
}
