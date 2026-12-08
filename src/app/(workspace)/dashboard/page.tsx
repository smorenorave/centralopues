import { requirePageAccess } from "@/lib/authorization";
import { Dashboard } from "@/components/Dashboard";

export const metadata = { title: "Centro de operaciones" };
export default async function DashboardPage() { await requirePageAccess("/dashboard");  return <Dashboard/>; }
