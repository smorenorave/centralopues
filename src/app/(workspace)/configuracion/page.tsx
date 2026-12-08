import { requirePageAccess } from "@/lib/authorization";
import { BusinessSettings } from "@/components/BusinessSettings";
export const metadata = { title: "Configuración del negocio" };
export default async function SettingsPage() { await requirePageAccess("/configuracion");  return <BusinessSettings/>; }
