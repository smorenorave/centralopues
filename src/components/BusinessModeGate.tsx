"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useBusinessPreferences } from "./BusinessPreferences";

export function BusinessModeGate({ children }: { children: React.ReactNode }) {
  const { businessMode, appointmentsEnabled } = useBusinessPreferences();
  const pathname = usePathname();
  if (!appointmentsEnabled && (pathname === "/citas" || pathname.startsWith("/citas/"))) return <section className="panel"><h2>Citas está desactivado</h2><p>Las citas y los bonos se conservan.</p><Link className="button secondary" href="/configuracion">Ir a configuración</Link></section>;
  const disabled = businessMode === "PRODUCTS" ? ["/servicios", "/citas"] : businessMode === "SERVICES" ? ["/productos", "/inventario", "/insumos", "/proveedores"] : [];
  if (disabled.some((path) => pathname === path || pathname.startsWith(`${path}/`))) return <section className="panel"><h2>Módulo desactivado en esta modalidad</h2><p>Los registros se conservan y sus ventas siguen disponibles en los reportes históricos. Puedes cambiar la modalidad desde la configuración del negocio.</p><Link className="button secondary" href="/configuracion">Ir a configuración</Link></section>;
  return children;
}
