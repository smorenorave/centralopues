export type Attribute = { name: string; value: string };
export type PublicVariant = {
  id: string; name: string; sku: string; attributes: Attribute[]; description: string | null;
  price: number; originalPrice: number; imageUrl: string | null; available: boolean;
};
export type PublicProduct = {
  id: string; name: string; sku: string; category: string | null; brand: string | null;
  description: string | null; features: string | null; unit: string;
  extraDescription: string; attributes: Attribute[]; images: string[];
  price: number; originalPrice: number; available: boolean; variants: PublicVariant[];
};
export type PublicLanding = {
  slug: string; name: string; currency: string; logoUrl: string | null; products: PublicProduct[];
  bannerUrl: string | null; primaryColor: string; buttonColor: string; contactInfo: string; whatsapp: string;
  offerSummary: string; mainBenefit: string; differentiator: string;
};
export type LandingSettings = {
  slug: string; enabled: boolean; whatsapp: string;
  brandName: string; offerSummary: string; targetAudience: string; priceSummary: string;
  mainBenefit: string; differentiator: string; trafficSource: string; conversionGoal: string;
  primaryColor: string; buttonColor: string; contactInfo: string; logoUrl: string | null; bannerUrl: string | null;
};
export type LandingEditorProduct = {
  id: string; name: string; category: string | null; active: boolean; selected: boolean;
  extraDescription: string; attributes: Attribute[]; images: { id: string; url: string }[];
};
export type LandingEditor = {
  page: LandingSettings | null; publicBaseUrl: string | null; products: LandingEditorProduct[];
};
