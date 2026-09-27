import type { Prisma } from "@/generated/prisma-client";
import { AppError } from "./errors";

export const PROMOTION_CONFLICT_MESSAGE = "Este producto ya tiene una promoción asignada. Edita o elimina la promoción existente antes de crear una nueva.";

export async function assertNoDirectPromotionConflicts(
  client: Prisma.TransactionClient,
  input: { businessId: string; productIds: string[]; variantIds?: string[]; active: boolean; endsAt: Date | null; excludePromotionId?: string },
) {
  if (!input.active || (input.endsAt && input.endsAt <= new Date())) return;
  const conflict = await client.promotionProduct.findFirst({
    where: {
      businessId: input.businessId,
      productId: { in: input.productIds },
      promotion: {
        is: {
          active: true,
          ...(input.excludePromotionId ? { id: { not: input.excludePromotionId } } : {}),
          OR: [{ endsAt: null }, { endsAt: { gt: new Date() } }],
        },
      },
    },
    select: { productId: true },
  });
  if (conflict) throw new AppError(PROMOTION_CONFLICT_MESSAGE, 409, "PRODUCT_PROMOTION_CONFLICT");
  const variantConflict = input.variantIds?.length ? await client.promotionVariant.findFirst({
    where: {
      businessId: input.businessId,
      variantId: { in: input.variantIds },
      promotion: { is: { active: true, ...(input.excludePromotionId ? { id: { not: input.excludePromotionId } } : {}), OR: [{ endsAt: null }, { endsAt: { gt: new Date() } }] } },
    },
    select: { variantId: true },
  }) : null;
  if (variantConflict) throw new AppError("Esta variante ya tiene una promoción asignada. Edita o elimina la promoción existente antes de crear una nueva.", 409, "VARIANT_PROMOTION_CONFLICT");
}
