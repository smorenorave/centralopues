import { requirePageAccess } from "@/lib/authorization";
import { CatalogManager } from "@/components/CatalogManager";
export const metadata = { title: "Productos" };
export default async function ProductsPage() { await requirePageAccess("/productos");  return <CatalogManager mode="PRODUCT"/>; }
