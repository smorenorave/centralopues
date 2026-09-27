import type { Prisma } from "@/generated/prisma-client";
import { fromCents, toCents } from "./money";

export type PromotionValue = {
  id: string;
  name: string;
  type: string;
  fixedPrice: Prisma.Decimal | number | string | null;
  discountPercent: Prisma.Decimal | number | string | null;
  active: boolean;
  startsAt: Date | string | null;
  endsAt: Date | string | null;
  applyToChildren?: boolean;
};

export type PromotionLinkValue = { promotion: PromotionValue };

export function isScheduledActive(value: { active: boolean; startsAt: Date | string | null; endsAt: Date | string | null }, now = new Date()) {
  return value.active && (!value.startsAt || new Date(value.startsAt) <= now) && (!value.endsAt || new Date(value.endsAt) > now);
}

export function isActiveOrScheduled(value: { active: boolean; endsAt: Date | string | null }, now = new Date()) {
  return value.active && (!value.endsAt || new Date(value.endsAt) > now);
}

function promotionCandidates(originalPrice: number, links: PromotionLinkValue[], now: Date) {
  const candidates = links.filter((link) => isScheduledActive(link.promotion, now)).map(({ promotion }) => {
    const price = promotion.type === "FIXED_PRICE"
      ? Number(promotion.fixedPrice)
      : fromCents(Math.round(toCents(originalPrice) * (1 - Number(promotion.discountPercent) / 100)));
    return { promotion, price: Math.max(0, price) };
  }).filter((candidate) => Number.isFinite(candidate.price) && candidate.price < originalPrice);
  candidates.sort((a, b) => a.price - b.price || a.promotion.name.localeCompare(b.promotion.name, "es"));
  return candidates;
}

export function getPromotionalPrice(originalPrice: number, directLinks: PromotionLinkValue[] = [], inheritedLinks: PromotionLinkValue[] = [], now = new Date()) {
  const directWinner = promotionCandidates(originalPrice, directLinks, now)[0];
  const inheritedWinner = directWinner ? undefined : promotionCandidates(originalPrice, inheritedLinks.filter((link) => link.promotion.applyToChildren), now)[0];
  const winner = directWinner ?? inheritedWinner;
  return {
    originalPrice,
    price: winner?.price ?? originalPrice,
    promotion: winner ? {
      id: winner.promotion.id,
      name: winner.promotion.name,
      type: winner.promotion.type,
      discountPercent: winner.promotion.type === "PERCENTAGE" ? Number(winner.promotion.discountPercent) : Math.round((1 - winner.price / originalPrice) * 10000) / 100,
      endsAt: winner.promotion.endsAt,
      source: directWinner ? "DIRECT" as const : "INHERITED" as const,
    } : null,
  };
}
