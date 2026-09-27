"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Activity, Building2, KeyRound, LayoutDashboard, LogOut, Menu, ShieldCheck, TriangleAlert, X } from "lucide-react";
import { useState } from "react";

const navigation = [
  { href: "/admin", label: "Resumen", icon: LayoutDashboard },
  { href: "/admin/negocios", label: "Gestión de negocios", icon: Building2 },
  { href: "/admin/recuperaciones", label: "Solicitudes de recuperación", icon: KeyRound },
  { href: "/admin/actividad", label: "Auditoría administrativa", icon: Activity },
  { href: "/admin/errores", label: "Eventos y errores", icon: TriangleAlert },
];

export function AdminShell({ children, adminName }: { children: React.ReactNode; adminName: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const active = (href: string) => href === "/admin" ? pathname === href : pathname.startsWith(href);
  async function logout() {
    await fetch("/api/admin/auth/logout", { method: "POST" });
    router.replace("/admin/login");
    router.refresh();
  }
  return <div className="admin-shell">
    <aside className={`admin-sidebar ${open ? "open" : ""}`}>
      <div className="admin-brand"><span><ShieldCheck size={21}/></span><div><strong>Control central</strong><small>Centro Operaciones</small></div><button className="icon-button admin-close" onClick={() => setOpen(false)} aria-label="Cerrar menú"><X size={20}/></button></div>
      <div className="admin-scope"><ShieldCheck size={16}/><div><strong>Entorno global</strong><small>Acceso separado de los negocios</small></div></div>
      <nav className="admin-nav" aria-label="Administración principal">{navigation.map((item) => <Link key={item.href} href={item.href} className={active(item.href) ? "active" : ""} onClick={() => setOpen(false)}><item.icon size={18}/><span>{item.label}</span></Link>)}</nav>
      <div className="admin-user"><span>{adminName.slice(0, 1).toUpperCase()}</span><div><strong>{adminName}</strong><small>Superadministrador</small></div><button className="icon-button" onClick={logout} aria-label="Cerrar sesión"><LogOut size={18}/></button></div>
    </aside>
    {open && <button className="sidebar-backdrop" aria-label="Cerrar menú" onClick={() => setOpen(false)}/>} 
    <main className="admin-main"><header className="admin-mobile-header"><button className="icon-button" onClick={() => setOpen(true)} aria-label="Abrir menú"><Menu size={22}/></button><strong>Control central</strong><ShieldCheck size={20}/></header><div className="admin-content">{children}</div></main>
  </div>;
}
