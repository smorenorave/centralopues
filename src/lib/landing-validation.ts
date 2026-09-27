import { z } from "zod";
import { AppError } from "./app-error";
import { fromCents, toCents } from "./money";

const reserved = new Set(["www", "api", "admin", "login", "registro", "tiendas", "tienda", "landing-page", "_next", "favicon", "soporte"]);
export const landingSlug = z.string().trim().toLowerCase().min(3).max(63)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Usa letras sin tildes, números y guiones intermedios.")
  .refine((slug) => !reserved.has(slug), "Esta dirección está reservada.");
export const landingSettingsSchema = z.object({
  slug: landingSlug,
  enabled: z.boolean(),
  whatsapp: z.string().trim().transform((value) => value.replace(/[\s()+-]/g, ""))
    .pipe(z.string().regex(/^[1-9]\d{7,14}$/, "Incluye el código de país y entre 8 y 15 dígitos.")),
  primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  buttonColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  contactInfo: z.string().trim().max(2000).optional(),
  brandName: z.string().trim().max(160).optional(),
  offerSummary: z.string().trim().max(5000).optional(),
  targetAudience: z.string().trim().max(3000).optional(),
  priceSummary: z.string().trim().max(300).optional(),
  mainBenefit: z.string().trim().max(3000).optional(),
  differentiator: z.string().trim().max(3000).optional(),
  trafficSource: z.string().trim().max(120).optional(),
  conversionGoal: z.string().trim().max(120).optional(),
});
export const landingProductSchema = z.object({
  selected: z.boolean(),
  extraDescription: z.string().trim().max(5000),
  attributes: z.array(z.object({ name: z.string().trim().min(1).max(80), value: z.string().trim().min(1).max(300) })).max(30),
});
export const landingOrderSchema = z.object({
  productId: z.string().min(1).max(191), variantId: z.string().min(1).max(191).nullable(),
  quantity: z.number().int().min(1).max(9999), expectedPrice: z.number().finite().min(0),
});

export function whatsappOrder(input: {
  whatsapp: string; currency: string; name: string; variant: string | null; quantity: number; price: number; expectedPrice: number;
}) {
  if (toCents(input.price) !== toCents(input.expectedPrice)) throw new AppError("El precio cambió. Revisa el precio actualizado y vuelve a intentarlo.", 409, "PRICE_CHANGED");
  const total = fromCents(toCents(input.price) * input.quantity);
  const format = (value: number) => new Intl.NumberFormat("es-CO", { style: "currency", currency: input.currency }).format(value);
  const text = ["Hola, quiero pedir:", `Producto: ${input.name}`, `Opción: ${input.variant ?? "Presentación única"}`,
    `Cantidad: ${input.quantity}`, `Precio unitario: ${format(input.price)} (${input.currency})`, `Total: ${format(total)} (${input.currency})`].join("\n");
  return { url: `https://wa.me/${input.whatsapp}?text=${encodeURIComponent(text)}`, price: input.price, total };
}

