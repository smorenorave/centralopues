import { requirePageAccess } from "@/lib/authorization";
import { CatalogManager } from "@/components/CatalogManager";
export const metadata = { title: "Servicios" };
export default async function ServicesPage() { await requirePageAccess("/servicios");  return <CatalogManager mode="SERVICE"/>; }
