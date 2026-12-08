import { requirePageAccess } from "@/lib/authorization";
import { SalesManager } from "@/components/SalesManager";
export const metadata = { title: "Ventas" };
export default async function SalesPage() { await requirePageAccess("/ventas");  return <SalesManager/>; }
