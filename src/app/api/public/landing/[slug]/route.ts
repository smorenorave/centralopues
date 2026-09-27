import { publicCatalog, landingError, landingJson } from "@/lib/landing";
export const dynamic = "force-dynamic";
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  try { return landingJson(await publicCatalog((await params).slug)); }
  catch (error) { return landingError(error); }
}
