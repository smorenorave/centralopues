import { CatalogManager } from "@/components/CatalogManager";
export const metadata = { title: "Crear producto" };
export default function NewProductPage(){ return <CatalogManager mode="PRODUCT" startCreating="PRODUCT"/>; }
