import { cache } from "react";
import { notFound } from "next/navigation";
import { centralo } from "../../lib/centralo";
import { Storefront } from "../../components/Storefront";
import type { PublicLanding } from "../../../../../packages/landing-contract";
export const dynamic = "force-dynamic";
const loadStore = cache(async (slug: string): Promise<PublicLanding> => {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length < 3 || slug.length > 63) notFound();
  const response = await centralo(slug);
  if (response.status === 404) notFound();
  if (!response.ok) throw new Error("Tienda temporalmente no disponible.");
  return response.json();
});
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const data = await loadStore((await params).slug);
  return { title: data.name + " · Tienda online", description: (data.offerSummary || "Explora los productos de " + data.name + " y haz tu pedido por WhatsApp.").slice(0, 160) };
}
export default async function StorePage({ params }: { params: Promise<{ slug: string }> }) {
  return <Storefront initial={await loadStore((await params).slug)}/>;
}
