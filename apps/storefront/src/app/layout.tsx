import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = { title: "Tiendas · Centralo Pues", description: "Descubre productos y realiza tu pedido por WhatsApp." };
export default function Layout({ children }: { children: React.ReactNode }) { return <html lang="es"><body>{children}</body></html>; }

