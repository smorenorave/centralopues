"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { ArrowRight, BarChart3, Boxes, CheckCircle2, Eye, EyeOff, ShoppingBag, Sparkles } from "lucide-react";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault(); setLoading(true); setError("");
    try {
      const response = await fetch("/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      window.location.href = "/dashboard";
    } catch (caught) { setError(caught instanceof Error ? caught.message : "No pudimos iniciar sesión."); setLoading(false); }
  }

  return <main className="login-shell">
    <section className="login-story">
      <div className="brand-lockup"><span className="brand-mark"><Sparkles size={20}/></span><span>Centro Operaciones</span></div>
      <div className="login-copy">
        <span className="eyebrow light">Tu negocio, bajo control</span>
        <h1>Decide mejor.<br/>Vende más rápido.</h1>
        <p>Ventas, inventario y relaciones comerciales en un solo lugar, diseñado para el ritmo real de un pequeño negocio.</p>
        <div className="feature-pills">
          <span><ShoppingBag size={17}/> Venta rápida</span><span><Boxes size={17}/> Stock al día</span><span><BarChart3 size={17}/> Métricas útiles</span>
        </div>
      </div>
      <div className="login-proof"><CheckCircle2 size={18}/><span>Datos de cada negocio aislados y operaciones auditables</span></div>
    </section>
    <section className="login-panel">
      <form className="login-card" onSubmit={submit}>
        <div><span className="eyebrow">Bienvenido</span><h2>Inicia sesión</h2><p>Accede al centro de trabajo de tu negocio.</p></div>
        {error && <div className="alert danger" role="alert">{error}</div>}
        <label className="field"><span>Correo</span><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required/></label>
        <label className="field"><span>Contraseña</span><span className="password-field"><input type={show ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required/><button type="button" aria-label={show ? "Ocultar contraseña" : "Mostrar contraseña"} onClick={() => setShow(!show)}>{show ? <EyeOff size={18}/> : <Eye size={18}/>}</button></span></label>
        <p className="forgot-password-link"><Link href="/recuperar-contrasena">¿Olvidaste tu contraseña?</Link></p>
        <button className="button primary large full" disabled={loading}>{loading ? "Ingresando…" : <>Entrar al centro <ArrowRight size={18}/></>}</button>
        <p className="login-hint">¿Tu negocio aún no tiene cuenta? <Link href="/registro">Regístralo aquí</Link>.<br/>¿Administras la plataforma? <Link href="/admin/login">Acceso principal</Link>.</p>
      </form>
    </section>
  </main>;
}
