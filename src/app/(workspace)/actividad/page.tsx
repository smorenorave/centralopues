import { requirePageAccess } from "@/lib/authorization";
import { ActivityLog } from "@/components/ActivityLog";
export const metadata={title:"Actividad"};
export default async function ActivityPage(){ await requirePageAccess("/actividad"); return <ActivityLog/>;}
