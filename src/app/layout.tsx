import type { Metadata, Viewport } from "next";
import "@fontsource/noto-sans/400.css";
import "@fontsource/noto-sans/500.css";
import "@fontsource/noto-sans/600.css";
import "@fontsource/noto-sans/700.css";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Centro Operaciones", template: "%s · Centro Operaciones" },
  description: "Gestión comercial sencilla para pequeños negocios",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0d322b" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="es"><body>{children}</body></html>;
}
