import { requirePageAccess } from "@/lib/authorization";
import { CatalogManager } from "@/components/CatalogManager";
export const metadata = { title: "Inventario" };
export default async function InventoryPage() { await requirePageAccess("/inventario");  return <CatalogManager/>; }
