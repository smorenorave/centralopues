"use client";

import { can, canVisit } from "@/lib/access-policy";
import { RegisterNotice } from "./RegisterNotice";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { CalendarDays, Activity, BadgePercent, BarChart3, BookOpen, Boxes, ContactRound, FlaskConical, LayoutDashboard, LogOut, Menu, Package, Plus, Settings, ShoppingCart, Sparkles, Truck, WalletCards, Wrench, X } from "lucide-react";
import { useEffect, useState, type CSSProperties } from "react";
import { Landmark } from "lucide-react";
import { contrastText, readableColor } from "@/lib/business-preferences";
import { BusinessPreferencesContext, type Preferences } from "./BusinessPreferences";
import { ProductImage } from "./ProductImage";
import { BusinessModeGate } from "./BusinessModeGate";

const navigation = [
  { href: "/usuarios", label: "Usuarios y permisos", short: "Usuarios", icon: ContactRound },
  { href: "/dashboard", label: "Dashboard", short: "Inicio", icon: LayoutDashboard },
  { href: "/citas", label: "Citas", short: "Citas", icon: CalendarDays },
  { href: "/caja", label: "Cierre de caja", short: "Caja", icon: WalletCards },
  { href: "/ventas", label: "Ventas", short: "Ventas", icon: ShoppingCart },
  { href: "/productos", label: "Productos", short: "Productos", icon: Package },
  { href: "/catalogo", label: "Catálogo", short: "Catálogo", icon: BookOpen },
  { href: "/promociones", label: "Promociones", short: "Promos", icon: BadgePercent },
  { href: "/servicios", label: "Servicios", short: "Servicios", icon: Wrench },
  { href: "/insumos", label: "Insumos", short: "Insumos", icon: FlaskConical },
  { href: "/inventario", label: "Inventario", short: "Inventario", icon: Boxes },
  { href: "/documentos", label: "Documentos", short: "Docs", icon: ContactRound },
  { href: "/clientes", label: "Clientes", short: "Clientes", icon: ContactRound },
  { href: "/proveedores", label: "Proveedores", short: "Proveedores", icon: Truck },
  { href: "/gastos", label: "Gastos", short: "Gastos", icon: WalletCards },
  { href: "/reportes", label: "Reportes", short: "Reportes", icon: BarChart3 },
  { href: "/conciliacion", label: "Conciliación bancaria", short: "Conciliar", icon: Landmark },
  { href: "/configuracion", label: "Configuración del negocio", short: "Config.", icon: Settings },
  { href: "/actividad", label: "Actividad", short: "Actividad", icon: Activity },
];

const mobileNavigation = navigation.filter((item) => ["/dashboard", "/ventas", "/citas", "/inventario", "/clientes"].includes(item.href));

export function AppShell({ children, userName, businessName, preferences }: { children: React.ReactNode; userName: string; businessName: string; preferences: Preferences }) {
  const [saved, setSaved] = useState(preferences);
  const [displayName, setDisplayName] = useState(businessName);
  useEffect(() => { setSaved(preferences); setDisplayName(businessName); }, [preferences, businessName]);
  useEffect(() => { const update = (event: Event) => { const detail = (event as CustomEvent<Partial<Preferences> & { name?: string }>).detail; setSaved((current) => ({ ...current, ...detail })); if (detail.name) setDisplayName(detail.name); }; window.addEventListener("business-preferences-updated", update); return () => window.removeEventListener("business-preferences-updated", update); }, [preferences]);
  const prefs = saved;
  const { appearance: colors } = prefs;
  const visibleNavigation = navigation.filter((item) => canVisit(prefs,item.href) && !(item.href === "/citas" && !prefs.appointmentsEnabled) && !(prefs.businessMode === "PRODUCTS" && ["/servicios", "/citas"].includes(item.href)) && !(prefs.businessMode === "SERVICES" && ["/productos", "/inventario", "/insumos", "/proveedores"].includes(item.href)) && !(["/conciliacion", "/documentos", "/caja"].includes(item.href) && prefs.role !== "ADMIN"));
  const theme = { "--brand": colors.primary, "--brand-strong": colors.primary, "--brand-soft": `${colors.primary}18`, "--coral": colors.secondary, "--coral-soft": `${colors.secondary}18`, "--canvas": colors.background, "--canvas-ink": contrastText(colors.background), "--heading": readableColor(colors.headings, "#ffffff"), "--canvas-heading": readableColor(colors.headings, colors.background), "--button": colors.buttons, "--button-ink": contrastText(colors.buttons), "--menu": colors.menu, "--menu-ink": contrastText(colors.menu), "--primary-ink": contrastText(colors.primary), "--gold": colors.highlights, "--gold-soft": `${colors.highlights}25`, "--logo-size": `${prefs.logoSize}px` } as CSSProperties;
  // Portaled dialogs inherit the same tenant theme. Restore it when leaving the workspace.
  useEffect(() => {
    const root = document.documentElement;
    const values = { "--brand": colors.primary, "--brand-strong": colors.primary, "--brand-soft": `${colors.primary}18`, "--coral": colors.secondary, "--button": colors.buttons, "--button-ink": contrastText(colors.buttons), "--heading": readableColor(colors.headings, "#ffffff"), "--gold": colors.highlights };
    const previous = Object.keys(values).map((key) => [key, root.style.getPropertyValue(key)]);
    Object.entries(values).forEach(([key, value]) => root.style.setProperty(key, value));
    return () => { previous.forEach(([key, value]) => { if (value) root.style.setProperty(key, value); else root.style.removeProperty(key); }); };
  }, [colors]);
  const pathname = usePathname(); const router = useRouter(); const [open, setOpen] = useState(false);
  const active = (href: string) => pathname === href || (href !== "/dashboard" && pathname.startsWith(`${href}/`)) || (href === "/configuracion" && ["/landing-page", "/importar"].some((path) => pathname === path || pathname.startsWith(`${path}/`)));
  async function logout() { await fetch("/api/auth/logout", { method: "POST" }); router.replace("/login"); router.refresh(); }
  return <BusinessPreferencesContext.Provider value={prefs}><div className="app-shell" style={theme} data-business-mode={prefs.businessMode}>
    <RegisterNotice/><aside className={`sidebar ${open ? "open" : ""}`}>
      <div className="sidebar-brand sidebar-brand-logo-only">{prefs.logoUrl ? <ProductImage src={prefs.logoUrl} name={displayName} className="workspace-logo"/> : <span className="brand-mark" role="img" aria-label={displayName}><Sparkles size={19}/></span>}<button className="icon-button sidebar-close" onClick={() => setOpen(false)} aria-label="Cerrar menú"><X size={20}/></button></div>
      <nav className="sidebar-nav" aria-label="Navegación principal">
        <p>OPERACIÓN</p>
        {visibleNavigation.map((item) => <Link key={item.href} href={item.href} className={active(item.href) ? "active" : ""} onClick={() => setOpen(false)}><item.icon size={19}/><span>{item.label}</span></Link>)}
      </nav>
      <Link href="/mi-cuenta" className="button">Mi cuenta</Link><div className="sidebar-footer"><div className="avatar">{userName.slice(0, 1).toUpperCase()}</div><div><strong>{userName}</strong><small>{prefs.role==='ADMIN'?'Administrador':'Colaborador'}</small></div><button className="icon-button" onClick={logout} aria-label="Cerrar sesión"><LogOut size={18}/></button></div>
    </aside>
    {open && <button className="sidebar-backdrop" aria-label="Cerrar menú" onClick={() => setOpen(false)}/>} 
    <div className="app-main">
      <header className="mobile-header"><button className="icon-button" onClick={() => setOpen(true)} aria-label="Abrir menú"><Menu size={22}/></button><div className="mobile-brand">{prefs.logoUrl ? <ProductImage src={prefs.logoUrl} name={displayName} className="workspace-logo"/> : <span className="brand-mark mini"><Sparkles size={15}/></span>}<strong>{displayName}</strong></div>{can(prefs,"sales.create")&&<Link href="/ventas/nueva" className="icon-button accent" aria-label="Nueva venta"><Plus size={22}/></Link>}</header>
      <div className="content"><div className="workspace-header">{prefs.logoUrl ? <ProductImage src={prefs.logoUrl} name={displayName} className="workspace-logo"/> : <span className="brand-mark mini"><Sparkles size={16}/></span>}<strong>{displayName}</strong></div><BusinessModeGate>{children}</BusinessModeGate></div>
    </div>
    <nav className="bottom-nav" aria-label="Navegación móvil" style={{ gridTemplateColumns: `repeat(${mobileNavigation.filter(item => visibleNavigation.includes(item)).length + 1}, minmax(0, 1fr))` }}>
      {mobileNavigation.filter((item) => visibleNavigation.includes(item)).map((item) => <Link key={item.href} href={item.href} className={active(item.href) ? "active" : ""}><item.icon size={20}/><span>{item.short}</span></Link>)}
      <button onClick={() => setOpen(true)}><Menu size={20}/><span>Más</span></button>
    </nav>
  </div></BusinessPreferencesContext.Provider>;
}
