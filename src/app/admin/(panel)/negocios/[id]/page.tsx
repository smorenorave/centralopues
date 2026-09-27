import { BusinessDetail } from "@/components/admin/BusinessDetail";
export const metadata = { title: "Detalle del negocio" };
export default async function BusinessDetailPage({ params }: { params: Promise<{ id: string }> }) { const { id } = await params; return <BusinessDetail businessId={id}/>; }
