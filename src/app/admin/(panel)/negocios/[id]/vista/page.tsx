import { SupportPreview } from "@/components/admin/SupportPreview";
export const metadata = { title: "Vista de soporte" };
export default async function SupportPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ support?: string }> }) { const [{ id }, query] = await Promise.all([params, searchParams]); return query.support ? <SupportPreview businessId={id} supportId={query.support}/> : <div className="alert danger">Falta una sesión de soporte válida.</div>; }
