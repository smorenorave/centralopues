import { requirePageAccess } from "@/lib/authorization";
import { QuickSale } from "@/components/QuickSale";
export const metadata = { title: "Nueva venta" };
export default async function NewSalePage() { await requirePageAccess("/ventas/nueva");  return <QuickSale/>; }
