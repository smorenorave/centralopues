"use client";

import { FormEvent, useEffect, useState } from "react";
import { KeyRound, Save, Send } from "lucide-react";
import { fetchJson, jsonRequest } from "@/lib/client";
import { PasswordInput } from "@/components/PasswordInput";

type Credentials = { email: string };

export function CredentialsSettings() {
  const [email, setEmail] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => { fetchJson<Credentials>("/api/account/credentials").then((data) => setEmail(data.email)).catch((caught) => setError(caught instanceof Error ? caught.message : "No se pudo cargar el correo.")); }, []);

  async function save(event: FormEvent) {
    event.preventDefault(); setSaving(true); setMessage(""); setError("");
    try {
      const updated = await fetchJson<Credentials>("/api/account/credentials", jsonRequest("PATCH", { email, currentPassword, newPassword, confirmPassword }));
      setEmail(updated.email); setCurrentPassword(""); setNewPassword(""); setConfirmPassword(""); setMessage("Credenciales actualizadas. Inicia sesión nuevamente."); window.location.href = "/login";
    } catch (caught) { setError(caught instanceof Error ? caught.message : "No se pudieron actualizar las credenciales."); }
    finally { setSaving(false); }
  }

  async function requestRecovery() {
    setRequesting(true); setMessage(""); setError("");
    try { const result = await fetchJson<{ message: string }>("/api/auth/password/forgot", jsonRequest("POST", { identifier: email })); setMessage(result.message); }
    catch (caught) { setError(caught instanceof Error ? caught.message : "No se pudo solicitar la recuperación."); }
    finally { setRequesting(false); }
  }

  return <form className="panel form-grid" onSubmit={save}>
    <div className="panel-heading span-2"><div><span className="eyebrow">Acceso</span><h2>Correo y contraseña</h2></div><KeyRound size={21}/></div>
    <p className="section-help span-2">Para cambiar el correo o la contraseña debes confirmar primero tu contraseña actual.</p>
    {error && <div className="alert danger span-2">{error}</div>}{message && <div className="alert success span-2">{message}</div>}
    <label className="field span-2"><span>Correo de acceso *</span><input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required/></label>
    <label className="field span-2"><span>Contraseña actual *</span><PasswordInput autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} required/></label>
    <label className="field span-2"><span>Nueva contraseña</span><PasswordInput showLabel="nueva contraseña" autoComplete="new-password" minLength={12} value={newPassword} onChange={(event) => setNewPassword(event.target.value)} placeholder="Déjala vacía para conservarla"/></label>
    <label className="field span-2"><span>Confirmar nueva contraseña</span><PasswordInput showLabel="confirmación de contraseña" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required={!!newPassword}/></label>
    <div className="form-actions span-2"><button className="button primary" disabled={saving}><Save size={17}/>{saving ? "Actualizando…" : "Actualizar credenciales"}</button></div>
    <div className="security-recovery span-2"><div><strong>Recuperación administrada</strong><p>Crea una solicitud interna. El administrador podrá compartirte un código temporal por el medio acordado.</p></div><button type="button" className="button secondary" disabled={requesting || !email} onClick={() => void requestRecovery()}><Send size={16}/>{requesting ? "Solicitando…" : "Solicitar recuperación"}</button></div>
  </form>;
}
