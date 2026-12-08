import { requirePageAccess } from "@/lib/authorization";
import { PromotionsManager } from "@/components/PromotionsManager";

export default async function PromotionsPage() { await requirePageAccess("/promociones");  return <PromotionsManager/>; }
