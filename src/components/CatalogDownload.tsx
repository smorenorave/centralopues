"use client";

import { useEffect, useMemo, useState } from "react";
import { Download, FileText, PackageOpen, SlidersHorizontal } from "lucide-react";
import { fetchJson, waitForJob } from "@/lib/client";
import { formatMoney } from "@/lib/money";
import { EmptyState } from "./EmptyState";
import { LoadingState } from "./LoadingState";
import { PageHeader } from "./PageHeader";
import { ProductImage } from "./ProductImage";

type Business = { name: string; currency: string; logoUrl: string | null };
type Product = {
  id: string; variantId?: string | null; name: string; sku: string; category: string | null; description: string | null; imageUrl: string | null;
  price: number; originalPrice: number; promotion: { name: string; discountPercent: number } | null; stock: number; trackStock: boolean;
};
type Combo = { id: string; name: string; description: string|null; price: number; items: Array<{ quantity: number; product: { name: string; price: number; stock: number; trackStock: boolean } }> };
type CatalogEntry = Product & { effectiveCategory: string|null; isCombo: boolean; components?: string };
type Sort = "name" | "category" | "price";

export function CatalogDownload() {
  const [business, setBusiness] = useState<Business | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [combos, setCombos] = useState<Combo[]>([]);
  const [category, setCategory] = useState("");
  const [includeOutOfStock, setIncludeOutOfStock] = useState(false);
  const [sort, setSort] = useState<Sort>("name");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [generating, setGenerating] = useState(false);

  useEffect(() => {
    Promise.all([fetchJson<Business>("/api/business"), fetchJson<Product[]>("/api/products?type=PRODUCT&catalog=true"), fetchJson<Combo[]>("/api/combos?catalog=true")])
      .then(([businessData, productData, comboData]) => { setBusiness(businessData); setProducts(productData); setCombos(comboData); })
      .catch((caught) => setError(caught instanceof Error ? caught.message : "No se pudo cargar el catálogo."))
      .finally(() => setLoading(false));
  }, []);

  const normalized = useMemo<CatalogEntry[]>(() => [
    ...products.map((product) => ({ ...product, effectiveCategory: product.category, isCombo: false })),
    ...combos.map((combo) => { const tracked = combo.items.filter((item) => item.product.trackStock); return { id: `combo:${combo.id}`, variantId: null, name: combo.name, sku: `COMBO-${combo.id.slice(-6).toUpperCase()}`, category: "Combos", effectiveCategory: "Combos", description: combo.description, imageUrl: null, price: combo.price, originalPrice: combo.items.reduce((sum, item) => sum + item.product.price * item.quantity, 0), promotion: null, stock: tracked.length ? Math.max(0, Math.floor(Math.min(...tracked.map((item) => item.product.stock / item.quantity)))) : 0, trackStock: tracked.length > 0, isCombo: true, components: combo.items.map((item) => `${item.quantity} × ${item.product.name}`).join(" · ") }; }),
  ], [products, combos]);
  const categories = useMemo(() => [...new Set(normalized.map((product) => product.effectiveCategory).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, "es")), [normalized]);
  const shown = useMemo(() => normalized.filter((product) => (!category || product.effectiveCategory === category) && (includeOutOfStock || !product.trackStock || product.stock > 0)).sort((a, b) => {
    if (sort === "price") return a.price - b.price || a.name.localeCompare(b.name, "es");
    if (sort === "category") return (a.effectiveCategory ?? "").localeCompare(b.effectiveCategory ?? "", "es") || a.name.localeCompare(b.name, "es");
    return a.name.localeCompare(b.name, "es");
  }), [normalized, category, includeOutOfStock, sort]);

  const query = new URLSearchParams({ includeOutOfStock: String(includeOutOfStock), sort });
  if (category) query.set("category", category);
  const pdfUrl = `/api/catalog/pdf?${query.toString()}`;

  async function downloadPdf() {
    setGenerating(true); setError("");
    try {
      const queued = await fetchJson<{ jobId: string }>(pdfUrl, { method: "POST" });
      const job = await waitForJob(queued.jobId, 120_000);
      if (!job.downloadUrl) throw new Error("El PDF no quedó disponible para descargar.");
      const anchor = document.createElement("a");
      anchor.href = job.downloadUrl; anchor.download = job.filename ?? "catalogo.pdf";
      document.body.appendChild(anchor); anchor.click(); anchor.remove();
    } catch (caught) { setError(caught instanceof Error ? caught.message : "No se pudo generar el PDF."); }
    finally { setGenerating(false); }
  }

  if (loading) return <LoadingState label="Preparando catálogo…"/>;
  return <>
    <PageHeader eyebrow="Para tus clientes" title="Catálogo" description="Previsualiza los productos actuales y descarga un PDF profesional listo para compartir." actions={<button type="button" className="button primary" onClick={() => void downloadPdf()} disabled={generating}><Download size={18}/>{generating ? "Generando…" : "Descargar PDF"}</button>}/>
    {error && <div className="alert danger">{error}</div>}
    <section className="catalog-identity panel">
      <ProductImage src={business?.logoUrl ?? null} name={business?.name ?? "Negocio"} className="catalog-logo"/>
      <div><span className="eyebrow">Catálogo actual</span><h2>{business?.name}</h2><p>Los precios, variantes e imágenes se toman de la base de datos al momento de descargar.</p></div>
      <span className="catalog-count"><strong>{shown.length}</strong> referencias</span>
    </section>
    <section className="catalog-filter-panel">
      <div className="catalog-filter-title"><SlidersHorizontal size={18}/><strong>Opciones del PDF</strong></div>
      <label className="field"><span>Categoría</span><select value={category} onChange={(event) => setCategory(event.target.value)}><option value="">Todas las categorías</option>{categories.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
      <label className="field"><span>Ordenar por</span><select value={sort} onChange={(event) => setSort(event.target.value as Sort)}><option value="name">Nombre</option><option value="category">Categoría</option><option value="price">Precio</option></select></label>
      <label className="check-row catalog-stock-option"><input type="checkbox" checked={includeOutOfStock} onChange={(event) => setIncludeOutOfStock(event.target.checked)}/><span>Mostrar productos sin stock</span></label>
      <button type="button" className="button secondary" onClick={() => void downloadPdf()} disabled={generating}><FileText size={17}/>{generating ? "Procesando…" : "Generar con estos filtros"}</button>
    </section>
    {shown.length ? <section className="catalog-preview-grid">{shown.map((product) => <article className="catalog-preview-card" key={product.id}>
      <ProductImage src={product.imageUrl} name={product.name} className="catalog-product-image" zoomable/>
      <div className="catalog-product-copy"><small>{product.effectiveCategory ?? "Sin categoría"}</small><h3>{product.name}</h3>{product.description && <p>{product.description}</p>}{product.components && <p>{product.components}</p>}<span>{product.isCombo ? "Combo" : product.variantId ? `Variante · SKU ${product.sku}` : `SKU ${product.sku}`}</span></div>
      <footer><div className="promotional-price">{product.price < product.originalPrice && <small>{formatMoney(product.originalPrice, business?.currency)}</small>}<strong>{formatMoney(product.price, business?.currency)}</strong>{product.promotion && <span>-{product.promotion.discountPercent}%</span>}</div><small>{product.trackStock ? `${product.stock} disponibles` : "Disponible"}</small></footer>
    </article>)}</section> : <EmptyState icon={PackageOpen} title="No hay productos para estos filtros" description="Incluye productos sin stock o elige otra categoría."/>}
  </>;
}
