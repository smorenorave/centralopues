import { requirePageAccess } from "@/lib/authorization";
import { ExpensesManager } from "@/components/ExpensesManager";
export const metadata = { title: "Gastos" };
export default async function ExpensesPage() { await requirePageAccess("/gastos");  return <ExpensesManager/>; }
