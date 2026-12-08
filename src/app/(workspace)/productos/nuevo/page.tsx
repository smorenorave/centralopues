import { requirePageAccess } from "@/lib/authorization";
import { CatalogManager } from "@/components/CatalogManager";
export const metadata = { title: "Crear producto" };
export default async function NewProductPage(){ await requirePageAccess("/productos/nuevo");  return <CatalogManager mode="PRODUCT" startCreating="PRODUCT"/>; }
