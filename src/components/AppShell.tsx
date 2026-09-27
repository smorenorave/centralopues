"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Activity, BadgePercent, BarChart3, BookOpen, Boxes, ContactRound, FileUp, FlaskConical, LayoutDashboard, LogOut, Menu, Package, Plus, Settings, ShoppingCart, Sparkles, Truck, WalletCards, Wrench, X } from "lucide-react";
import { useState } from "react";

const navigation = [
  { href: "/landing-page", label: "Landing Page", short: "Landing", icon: Sparkles },
  { href: "/dashboard", label: "Dashboard", short: "Inicio", icon: LayoutDashboard },
  { href: "/ventas", label: "Ventas", short: "Ventas", icon: ShoppingCart },
  { href: "/productos", label: "Productos", short: "Productos", icon: Package },
  { href: "/catalogo", label: "Catálogo", short: "Catálogo", icon: BookOpen },
  { href: "/promociones", label: "Promociones", short: "Promos", icon: BadgePercent },
  { href: "/servicios", label: "Servicios", short: "Servicios", icon: Wrench },
  { href: "/insumos", label: "Insumos", short: "Insumos", icon: FlaskConical },
  { href: "/inventario", label: "Inventario", short: "Inventario", icon: Boxes },
  { href: "/clientes", label: "Clientes", short: "Clientes", icon: ContactRound },
  { href: "/proveedores", label: "Proveedores", short: "Proveedores", icon: Truck },
  { href: "/gastos", label: "Gastos", short: "Gastos", icon: WalletCards },
  { href: "/reportes", label: "Reportes", short: "Reportes", icon: BarChart3 },
  { href: "/importar", label: "Importar datos", short: "Importar", icon: FileUp },
  { href: "/configuracion", label: "Configuración del negocio", short: "Config.", icon: Settings },
  { href: "/actividad", label: "Actividad", short: "Actividad", icon: Activity },
];

const mobileNavigation = navigation.filter((item) => ["/dashboard", "/ventas", "/inventario", "/clientes"].includes(item.href));

export function AppShell({ children, userName, businessName }: { children: React.ReactNode; userName: string; businessName: string }) {
  const pathname = usePathname(); const router = useRouter(); const [open, setOpen] = useState(false);
  const active = (href: string) => pathname === href || (href !== "/dashboard" && pathname.startsWith(`${href}/`));
  async function logout() { await fetch("/api/auth/logout", { method: "POST" }); router.replace("/login"); router.refresh(); }
  return <div className="app-shell">
    <aside className={`sidebar ${open ? "open" : ""}`}>
      <div className="sidebar-brand"><span className="brand-mark"><Sparkles size={19}/></span><span><strong>Centro</strong><small>Operaciones</small></span><button className="icon-button sidebar-close" onClick={() => setOpen(false)} aria-label="Cerrar menú"><X size={20}/></button></div>
      <div className="business-chip"><span>{businessName.slice(0, 1).toUpperCase()}</span><div><strong>{businessName}</strong><small>Espacio de trabajo</small></div></div>
      <nav className="sidebar-nav" aria-label="Navegación principal">
        <p>OPERACIÓN</p>
        {navigation.map((item) => <Link key={item.href} href={item.href} className={active(item.href) ? "active" : ""} onClick={() => setOpen(false)}><item.icon size={19}/><span>{item.label}</span></Link>)}
      </nav>
      <div className="sidebar-footer"><div className="avatar">{userName.slice(0, 1).toUpperCase()}</div><div><strong>{userName}</strong><small>Administrador</small></div><button className="icon-button" onClick={logout} aria-label="Cerrar sesión"><LogOut size={18}/></button></div>
    </aside>
    {open && <button className="sidebar-backdrop" aria-label="Cerrar menú" onClick={() => setOpen(false)}/>} 
    <div className="app-main">
      <header className="mobile-header"><button className="icon-button" onClick={() => setOpen(true)} aria-label="Abrir menú"><Menu size={22}/></button><div className="mobile-brand"><span className="brand-mark mini"><Sparkles size={15}/></span><strong>{businessName}</strong></div><Link href="/ventas/nueva" className="icon-button accent" aria-label="Nueva venta"><Plus size={22}/></Link></header>
      <div className="content">{children}</div>
    </div>
    <nav className="bottom-nav" aria-label="Navegación móvil">
      {mobileNavigation.map((item) => <Link key={item.href} href={item.href} className={active(item.href) ? "active" : ""}><item.icon size={20}/><span>{item.short}</span></Link>)}
      <button onClick={() => setOpen(true)}><Menu size={20}/><span>Más</span></button>
    </nav>
  </div>;
}
