import { activeLanding, landingError, noStore } from "@/lib/landing";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { readTenantMedia } from "@/lib/media";
export const dynamic = "force-dynamic";
export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const page = await activeLanding((await params).slug);
    const query = new URL(request.url).searchParams;
    let path: string | null = null;
    if (query.get("logo") === "1") path = page.logoPath || page.business.logoPath;
    else if (query.get("banner") === "1") path = page.bannerPath;
    else {
      const productId = query.get("productId") ?? "";
      const product = await db.product.findFirst({ where: { id: productId, businessId: page.businessId, active: true,
        type: { in: ["PRODUCT", "SERVICE"] }, landingProduct: { businessId: page.businessId, selected: true } }, select: { imagePath: true } });
      if (!product) throw new AppError("Imagen no disponible.", 404);
      if (query.has("imageId")) path = (await db.landingImage.findFirst({ where: { id: query.get("imageId")!, productId, businessId: page.businessId }, select: { path: true } }))?.path ?? null;
      else if (query.has("variantId")) path = (await db.productVariant.findFirst({ where: { id: query.get("variantId")!, productId, businessId: page.businessId, active: true }, select: { imagePath: true } }))?.imagePath ?? null;
      else path = product.imagePath;
    }
    if (!path) throw new AppError("Imagen no disponible.", 404);
    const image = await readTenantMedia(page.businessId, path).catch(() => null);
    if (!image) throw new AppError("Imagen no disponible.", 404);
    return new Response(new Uint8Array(image), { headers: { ...noStore, "Content-Type": "image/webp" } });
  } catch (error) { return landingError(error); }
}

