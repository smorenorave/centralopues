import Link from "next/link";
import { FileUp } from "lucide-react";
import type { ImportType } from "@/lib/csv-import";
import { AccessControl } from "./AccessControl";

export function ImportXmlLink({ type }: { type: ImportType }) {
  return <AccessControl permission="ADMIN"><Link className="button secondary" href={`/importar?type=${type}`}><FileUp size={17}/>Importar CSV</Link></AccessControl>;
}
