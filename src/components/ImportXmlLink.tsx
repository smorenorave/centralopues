import Link from "next/link";
import { FileUp } from "lucide-react";
import type { ImportType } from "@/lib/csv-import";

export function ImportXmlLink({ type }: { type: ImportType }) {
  return <Link className="button secondary" href={`/importar?type=${type}`}><FileUp size={17}/>Importar CSV</Link>;
}
