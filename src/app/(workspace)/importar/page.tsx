import { ImportManager } from "@/components/ImportManager";
import { importTypes, type ImportType } from "@/lib/csv-import";

export default async function ImportPage({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  const params = await searchParams;
  const initialType = importTypes.includes(params.type as ImportType) ? params.type as ImportType : "PRODUCT";
  return <ImportManager initialType={initialType}/>;
}
