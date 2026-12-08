import { requirePageAccess } from "@/lib/authorization";
import { Reports } from "@/components/Reports";
export const metadata = { title: "Reportes" };
export default async function ReportsPage() { await requirePageAccess("/reportes");  return <Reports/>; }
