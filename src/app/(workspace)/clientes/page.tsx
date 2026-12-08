import { requirePageAccess } from "@/lib/authorization";
import { CustomersManager } from "@/components/CustomersManager";
import { BasicCustomersManager } from "@/components/BasicCustomersManager";
export const metadata = { title: "Clientes" };
export default async function CustomersPage() { const session=await requirePageAccess("/clientes"); return session.role==="ADMIN"?<CustomersManager/>:<BasicCustomersManager/>; }
