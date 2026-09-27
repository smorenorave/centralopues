"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { ArrowRight, Building2, Eye, EyeOff, LockKeyhole, ShieldCheck } from "lucide-react";

export default function PlatformLoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault(); setLoading(true); setError("");
    try {
      const response = await fetch("/api/admin/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      window.location.href = "/admin";
    } catch (caught) { setError(caught instanceof Error ? caught.message : "No fue posible iniciar sesión."); setLoading(false); }
  }
  return <main className="login-shell admin-login-shell">
    <section className="login-story admin-login-story"><div className="brand-lockup"><span className="brand-mark"><ShieldCheck size={20}/></span><span>Control central</span></div><div className="login-copy"><span className="eyebrow light">Administración de plataforma</span><h1>Supervisa.<br/>Asiste. Protege.</h1><p>Un espacio independiente para gestionar negocios, suscripciones, soporte y trazabilidad sin usar las credenciales de los clientes.</p><div className="feature-pills"><span><Building2 size={17}/> Gestión multi-negocio</span><span><LockKeyhole size={17}/> Sesión independiente</span><span><ShieldCheck size={17}/> Acciones auditadas</span></div></div><div className="login-proof"><ShieldCheck size={18}/><span>El acceso de soporte es temporal y de solo lectura</span></div></section>
    <section className="login-panel"><form className="login-card" onSubmit={submit}><div><span className="eyebrow">Acceso restringido</span><h2>Administrador principal</h2><p>Usa las credenciales globales aprovisionadas de forma segura.</p></div>{error && <div className="alert danger" role="alert">{error}</div>}<label className="field"><span>Correo</span><input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="username" required/></label><label className="field"><span>Contraseña</span><span className="password-field"><input type={show ? "text" : "password"} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" required/><button type="button" aria-label={show ? "Ocultar contraseña" : "Mostrar contraseña"} onClick={() => setShow(!show)}>{show ? <EyeOff size={18}/> : <Eye size={18}/>}</button></span></label><button className="button primary large full" disabled={loading}>{loading ? "Verificando…" : <>Entrar al panel <ArrowRight size={18}/></>}</button><p className="login-hint">¿Quieres entrar a un negocio? <Link href="/login">Ir al acceso comercial</Link></p></form></section>
  </main>;
}
