import { requirePageAccess } from "@/lib/authorization";
import { CatalogManager } from "@/components/CatalogManager";
export const metadata = { title: "Crear insumo" };
export default async function NewInputPage(){ await requirePageAccess("/insumos/nuevo");  return <CatalogManager mode="INPUT" startCreating="INPUT"/>; }
