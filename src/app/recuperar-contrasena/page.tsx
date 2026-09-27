"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { ArrowLeft, ArrowRight, KeyRound, Send, ShieldCheck, Sparkles } from "lucide-react";
import { PasswordInput } from "@/components/PasswordInput";

export default function ForgotPasswordPage() {
  const [step, setStep] = useState<"REQUEST" | "CODE" | "PASSWORD" | "DONE">("REQUEST");
  const [identifier, setIdentifier] = useState("");
  const [code, setCode] = useState("");
  const [verificationToken, setVerificationToken] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function requestRecovery(event: FormEvent) {
    event.preventDefault(); setLoading(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/auth/password/forgot", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ identifier }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error);
      setMessage(data.message); setStep("CODE");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "No pudimos procesar la solicitud."); }
    finally { setLoading(false); }
  }

  async function validateCode(event: FormEvent) {
    event.preventDefault(); setLoading(true); setError("");
    try {
      const response = await fetch("/api/auth/password/code", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ identifier, code }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error);
      setVerificationToken(data.verificationToken); setMessage(""); setStep("PASSWORD");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "El código ingresado no es válido o ya no está disponible."); }
    finally { setLoading(false); }
  }

  async function resetPassword(event: FormEvent) {
    event.preventDefault(); setLoading(true); setError("");
    try {
      const response = await fetch("/api/auth/password/reset", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ verificationToken, password, confirmPassword }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error);
      setMessage(data.message); setPassword(""); setConfirmPassword(""); setStep("DONE");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "No pudimos actualizar la contraseña."); }
    finally { setLoading(false); }
  }

  return <main className="login-shell">
    <section className="login-story"><div className="brand-lockup"><span className="brand-mark"><Sparkles size={20}/></span><span>Centro Operaciones</span></div><div className="login-copy"><span className="eyebrow light">Recuperación administrada</span><h1>Recupera el acceso.<br/>De forma segura.</h1><p>El administrador te compartirá un código temporal. No se enviarán correos ni enlaces externos.</p></div></section>
    <section className="login-panel">
      {step === "REQUEST" && <form className="login-card" onSubmit={requestRecovery}><div><span className="eyebrow">Recuperación</span><h2>¿Olvidaste tu contraseña?</h2><p>Escribe el correo o teléfono asociado a tu cuenta.</p></div>{error && <div className="alert danger" role="alert">{error}</div>}<label className="field"><span>Correo o teléfono</span><input value={identifier} onChange={(event) => setIdentifier(event.target.value)} autoComplete="username" required/></label><button className="button primary large full" disabled={loading}><Send size={18}/>{loading ? "Procesando…" : "Solicitar recuperación"}</button><p className="login-hint"><Link href="/login"><ArrowLeft size={13}/> Volver al inicio de sesión</Link></p></form>}
      {step === "CODE" && <form className="login-card" onSubmit={validateCode}><div><span className="eyebrow">Código temporal</span><h2>Ingresa tu código</h2><p>Pídele al administrador el código asociado a tu solicitud.</p></div>{message && <div className="alert success" role="status">{message}</div>}{error && <div className="alert danger" role="alert">{error}</div>}<label className="field"><span>Código de recuperación</span><input value={code} onChange={(event) => setCode(event.target.value.toUpperCase())} autoComplete="one-time-code" placeholder="XXXXX-XXXXX" maxLength={11} required/></label><button className="button primary large full" disabled={loading}><ShieldCheck size={18}/>{loading ? "Validando…" : "Validar código"}</button><p className="login-hint"><button type="button" className="link-button" onClick={() => { setStep("REQUEST"); setCode(""); setMessage(""); setError(""); }}><ArrowLeft size={13}/> Crear otra solicitud</button></p></form>}
      {step === "PASSWORD" && <form className="login-card" onSubmit={resetPassword}><div><span className="eyebrow">Código validado</span><h2>Nueva contraseña</h2><p>Usa al menos 12 caracteres.</p></div>{error && <div className="alert danger" role="alert">{error}</div>}<label className="field"><span>Nueva contraseña</span><PasswordInput showLabel="nueva contraseña" minLength={12} maxLength={128} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" required/></label><label className="field"><span>Confirmar nueva contraseña</span><PasswordInput showLabel="confirmación de contraseña" minLength={12} maxLength={128} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} autoComplete="new-password" required/></label><button className="button primary large full" disabled={loading}><KeyRound size={18}/>{loading ? "Actualizando…" : "Guardar nueva contraseña"}</button></form>}
      {step === "DONE" && <div className="login-card"><div><span className="eyebrow">Acceso recuperado</span><h2>Contraseña actualizada</h2><p>{message}</p></div><Link className="button primary large full" href="/login">Iniciar sesión <ArrowRight size={18}/></Link></div>}
    </section>
  </main>;
}
