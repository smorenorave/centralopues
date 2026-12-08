import { requirePageAccess } from "@/lib/authorization";
import { LandingPageManager } from "@/components/LandingPageManager";
export const metadata = { title: "Landing Page" };
export default async function Page() { await requirePageAccess("/landing-page");  return <LandingPageManager/>; }
