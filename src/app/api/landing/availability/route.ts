import { withAuthorization } from "@/lib/authorization";
import { db } from "@/lib/db";
import { landingSlug } from "@/lib/landing-validation";
import { landingError, landingJson, requireLandingAdmin } from "@/lib/landing";
async function handleGET(request: Request) {
  try {
    const session = await requireLandingAdmin();
    const slug = landingSlug.parse(new URL(request.url).searchParams.get("slug"));
    return landingJson({ slug, available: !(await db.landingPage.count({ where: { slug, businessId: { not: session.businessId } } })) });
  } catch (error) { return landingError(error); }
}

export const GET = withAuthorization("/api/landing/availability", "GET", handleGET);
