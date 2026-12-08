import { requirePageAccess } from "@/lib/authorization";
import { SuppliersManager } from "@/components/SuppliersManager";
export const metadata = { title: "Proveedores" };
export default async function SuppliersPage(){ await requirePageAccess("/proveedores"); return <SuppliersManager/>;}
