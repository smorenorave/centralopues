import { requirePageAccess } from "@/lib/authorization";
import { CatalogDownload } from "@/components/CatalogDownload";

export default async function CatalogPage() { await requirePageAccess("/catalogo");  return <CatalogDownload/>; }
