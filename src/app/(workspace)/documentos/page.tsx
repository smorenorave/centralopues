import { requirePageAccess } from "@/lib/authorization";
import { DocumentBank } from "@/components/ClinicalDocuments";
export default async function DocumentsPage() { await requirePageAccess("/documentos");  return <DocumentBank/>; }
