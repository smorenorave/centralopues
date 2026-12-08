import { requirePageAccess } from "@/lib/authorization";
import { CatalogManager } from "@/components/CatalogManager";
export const metadata = { title: "Insumos" };
export default async function InputsPage() { await requirePageAccess("/insumos");  return <CatalogManager mode="INPUT"/>; }
