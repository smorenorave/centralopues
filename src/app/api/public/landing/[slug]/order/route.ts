import { activeLanding, publishedProducts, landingError, landingJson } from "@/lib/landing";
import { landingOrderSchema, whatsappOrder } from "@/lib/landing-validation";
import { AppError } from "@/lib/errors";
import { getPromotionalPrice } from "@/lib/promotions";
import { serializeVariant } from "@/lib/product-variants";
export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const input = landingOrderSchema.parse(await request.json());
    const page = await activeLanding((await params).slug);
    const [product] = await publishedProducts(page.businessId, input.productId);
    if (!product) throw new AppError("Producto no disponible.", 404);
    const variant = input.variantId ? product.productVariants.find((item) => item.id === input.variantId) : null;
    if ((input.variantId && !variant) || (product.productVariants.length && !variant)) throw new AppError("Selecciona una opción disponible.", 422);
    const stock = variant ?? product;
    if (stock.trackStock && Number(stock.stock) < input.quantity) throw new AppError("La cantidad solicitada no está disponible.", 409, "UNAVAILABLE");
    const pricing = variant ? serializeVariant(product, variant) : getPromotionalPrice(Number(product.price), product.promotionLinks);
    return landingJson(whatsappOrder({ whatsapp: page.whatsapp, currency: page.business.currency, name: product.name,
      variant: variant ? serializeVariant(product, variant).variantName : null, quantity: input.quantity, price: pricing.price, expectedPrice: input.expectedPrice }));
  } catch (error) { return landingError(error); }
}

