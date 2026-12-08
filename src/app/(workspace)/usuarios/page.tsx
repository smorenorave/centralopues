import { requirePageAccess } from "@/lib/authorization";
import { AccessManager } from "@/components/AccessManager";
export const metadata={title:"Usuarios y permisos"};
export default async function UsersPage(){await requirePageAccess("/usuarios");return <AccessManager/>;}
