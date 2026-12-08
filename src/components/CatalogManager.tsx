"use client";
import { can } from "@/lib/access-policy";
import { AccessControl } from "./AccessControl";

import { RequirementsEditor, type Requirement } from "./ClinicalDocuments";
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Boxes, Camera, Edit3, FlaskConical, History, Layers3, PackageOpen, Plus, Search, SlidersHorizontal, Trash2, TriangleAlert, Wrench } from "lucide-react";
import { fetchJson, jsonRequest, waitForJob } from "@/lib/client";
import { useBusinessMoney } from "./useBusinessMoney";
import { EmptyState } from "./EmptyState";
import { LoadingState } from "./LoadingState";
import { Modal } from "./Modal";
import { PageHeader } from "./PageHeader";
import { ProductImage } from "./ProductImage";
import { ProductVariantsManager, type ManagedVariant } from "./ProductVariantsManager";
import { ImportXmlLink } from "./ImportXmlLink";
import { useBusinessPreferences } from "./BusinessPreferences";

type ReferenceType = "PRODUCT" | "SERVICE" | "INPUT";
type RecipeInput = { id: string; name: string; sku: string; unit: string; quantity: number };
type Product = {
  id: string; sku: string; name: string; type: ReferenceType; category: string | null; brand: string | null; barcode: string | null; description: string | null; features: string | null; imageUrl: string | null; unit: string;
  cost: number; price: number; ownPrice: number; stock: number; minStock: number; active: boolean; nextVariantSku?: number;
  taxRate: number; weight: number | null; trackStock: boolean; inputs: RecipeInput[];
  showInCatalog: boolean; showInSales: boolean;
  variants: ManagedVariant[];
};
type Movement = { id: string; type: string; quantity: number; stockBefore: number; stockAfter: number; note: string | null; createdAt: string; product: { name: string; sku: string }; supplier: { name: string } | null; user: { name: string } | null };
type Supplier = { id: string; name: string };
type ProductForm = {
  sku: string; name: string; type: ReferenceType; category: string; brand: string; barcode: string; description: string; features: string; unit: string;
  cost: number; price: number; taxRate: number; weight: number | null; stock: number; minStock: number; trackStock: boolean; showInCatalog: boolean; showInSales: boolean;
  inputs: Array<{ inputId: string; quantity: number }>;
};
type RememberedProductValues = Pick<ProductForm, "name" | "category" | "unit" | "stock" | "minStock" | "trackStock" | "showInCatalog" | "showInSales" | "inputs">;
type Me = { businessId: string };

const emptyForm = (type: ReferenceType): ProductForm => ({ sku: "", name: "", type, category: "", brand: "", barcode: "", description: "", features: "", unit: "unidad", cost: 0, price: 0, taxRate: 0, weight: null, stock: 0, minStock: 0, trackStock: type !== "SERVICE", showInCatalog: true, showInSales: true, inputs: [] });
const labels: Record<ReferenceType, string> = { PRODUCT: "Producto", SERVICE: "Servicio", INPUT: "Insumo" };

export function CatalogManager({ mode = "ALL", startCreating }: { mode?: "ALL" | ReferenceType; startCreating?: ReferenceType }) {
  const accessPreferences=useBusinessPreferences();
  const canReadAux=can(accessPreferences,"suppliers.read");
  const formatMoney = useBusinessMoney();
  const { businessMode, role } = useBusinessPreferences();
  const defaultType: ReferenceType = businessMode === "SERVICES" ? "SERVICE" : "PRODUCT";
  const permitted = useCallback((type: string) => businessMode === "BOTH" || (businessMode === "PRODUCTS" ? type !== "SERVICE" : type === "SERVICE"), [businessMode]);
  const [consentError, setConsentError] = useState("");
  const [consentRetry, setConsentRetry] = useState(0);
  const [consentRequirements, setConsentRequirements] = useState<Requirement[] | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [movements, setMovements] = useState<Movement[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"ALL" | ReferenceType>(mode);
  const [formOpen, setFormOpen] = useState(false);
  const [stockOpen, setStockOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [variantProduct, setVariantProduct] = useState<Product | null>(null);
  const [openVariantFormImmediately, setOpenVariantFormImmediately] = useState(false);
  const [selected, setSelected] = useState<Product | null>(null);
  const [form, setForm] = useState<ProductForm>(emptyForm(mode === "ALL" ? defaultType : mode));
  const [stockForm, setStockForm] = useState({ type: "IN", quantity: 1, note: "", unitCost: 0, supplierId: "" });
  useEffect(() => {
    if (!formOpen || form.type !== "SERVICE" || role !== "ADMIN") { setConsentRequirements(null); return; }
    let current = true; setConsentRequirements(null); setConsentError("");
    if (!selected) { setConsentRequirements([]); return; }
    fetchJson<{ services: {id:string;documentRequirements:Requirement[]}[] }>("/api/clinical?view=bank").then(bank=>{ if(current) setConsentRequirements(bank.services.find(s=>s.id===selected.id)?.documentRequirements ?? []); }).catch(error=>{ if(current) setConsentError(error instanceof Error ? error.message : "No se pudieron cargar los documentos."); });
    return () => { current = false; };
  }, [formOpen, selected, form.type, role, consentRetry]);
  const [message, setMessage] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [removeExistingImage, setRemoveExistingImage] = useState(false);
  const [configureVariantsAfterSave, setConfigureVariantsAfterSave] = useState(false);
  const openedInitialForm = useRef(false);
  const rememberedProduct = useRef<RememberedProductValues | null>(null);
  const [businessId, setBusinessId] = useState("");
  const [hasRememberedValues, setHasRememberedValues] = useState(false);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [productData, supplierData, me] = await Promise.all([fetchJson<Product[]>("/api/products"), canReadAux ? fetchJson<Supplier[]>("/api/suppliers") : Promise.resolve([]), fetchJson<Me>("/api/me")]);
      setProducts(productData); setSuppliers(supplierData);
      setVariantProduct((current) => current ? productData.find((product) => product.id === current.id) ?? current : null);
      setBusinessId(me.businessId);
      try {
        const stored = localStorage.getItem(`centralo:last-product:${me.businessId}`);
        rememberedProduct.current = stored ? JSON.parse(stored) as RememberedProductValues : null;
        setHasRememberedValues(!!rememberedProduct.current);
      } catch { rememberedProduct.current = null; setHasRememberedValues(false); }
    } catch (error) { setMessage(error instanceof Error ? error.message : "Error al cargar"); }
    finally { if (!silent) setLoading(false); }
  }, [canReadAux]);
  useEffect(() => { void load(); }, [load, businessMode]);
  // La apertura solo depende de que finalice la carga inicial de esta ruta dedicada.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (!loading && startCreating && !openedInitialForm.current) { openedInitialForm.current = true; openNew(startCreating); } }, [loading, startCreating]);
  useEffect(() => () => { if (imagePreview?.startsWith("blob:")) URL.revokeObjectURL(imagePreview); }, [imagePreview]);

  const shown = useMemo(() => products.filter((product) => {
    const variantText = product.variants.map((variant) => `${variant.sku} ${variant.barcode ?? ""} ${variant.variantName}`).join(" ");
    const matches = `${product.name} ${product.sku} ${product.category ?? ""} ${product.brand ?? ""} ${variantText}`.toLowerCase().includes(search.toLowerCase());
    return permitted(product.type) && matches && (filter === "ALL" || product.type === filter);
  }), [products, search, filter, permitted]);
  const inputs = products.filter((product) => product.type === "INPUT");
  const lowCount = products.reduce((count, product) => count + (product.variants.length ? product.variants.filter((variant) => variant.trackStock && variant.stock <= variant.minStock).length : product.trackStock && product.stock <= product.minStock ? 1 : 0), 0);

  function clearObjectPreview() { if (imagePreview?.startsWith("blob:")) URL.revokeObjectURL(imagePreview); }
  function newForm(type: ReferenceType) {
    const base = emptyForm(type);
    if (type !== "PRODUCT" || !rememberedProduct.current) return base;
    const validInputs = new Set(products.filter((product) => product.type === "INPUT" && product.active).map((product) => product.id));
    return { ...base, ...rememberedProduct.current, inputs: rememberedProduct.current.inputs.filter((item) => validInputs.has(item.inputId)) };
  }
  function openNew(type: ReferenceType) { if (!permitted(type)) return; clearObjectPreview(); setSelected(null); setForm(newForm(type)); setImageFile(null); setImagePreview(null); setRemoveExistingImage(false); setConfigureVariantsAfterSave(false); setMessage(""); setNotice(""); setFormOpen(true); }
  function clearRememberedValues() {
    rememberedProduct.current = null; setHasRememberedValues(false);
    if (businessId) localStorage.removeItem(`centralo:last-product:${businessId}`);
    setForm(emptyForm("PRODUCT"));
  }
  function edit(product: Product) {
    clearObjectPreview();
    setSelected(product);
    setForm({ sku: product.sku, name: product.name, type: product.type, category: product.category ?? "", brand: product.brand ?? "", barcode: product.barcode ?? "", description: product.description ?? "", features: product.features ?? "", unit: product.unit, cost: product.cost, price: product.ownPrice, taxRate: product.taxRate, weight: product.weight, stock: product.stock, minStock: product.minStock, trackStock: product.trackStock, showInCatalog: product.showInCatalog, showInSales: product.showInSales, inputs: product.inputs.map((input) => ({ inputId: input.id, quantity: input.quantity })) });
    setImageFile(null); setImagePreview(product.imageUrl); setRemoveExistingImage(false);
    setMessage(""); setNotice(""); setFormOpen(true);
  }
  function chooseImage(file: File | undefined) {
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) { setMessage("Formato no permitido. Usa JPG, PNG o WebP."); return; }
    if (file.size > 5 * 1024 * 1024) { setMessage("La imagen debe pesar máximo 5 MB."); return; }
    clearObjectPreview();
    setImageFile(file); setImagePreview(URL.createObjectURL(file)); setRemoveExistingImage(false); setMessage("");
  }
  function removeImage() {
    clearObjectPreview(); setImageFile(null); setImagePreview(null); setRemoveExistingImage(!!selected?.imageUrl);
  }
  async function save(event: FormEvent) {
    event.preventDefault(); setSaving(true); setMessage("");
    let saved: Product | null = null;
    const wasCreating = !selected;
    const shouldConfigureVariants = wasCreating && form.type === "PRODUCT" && configureVariantsAfterSave;
    try {
      const productPayload = shouldConfigureVariants ? { ...form, stock: 0, minStock: 0 } : form;
      saved = await fetchJson<Product>(selected ? `/api/products/${selected.id}` : "/api/products", jsonRequest(selected ? "PATCH" : "POST", { ...productPayload, ...(form.type === "SERVICE" && consentRequirements !== null ? {consentRequirements} : {}) }));
      if (!selected) setSelected(saved);

      let imageFailure = "";
      try {
        if (imageFile && form.type === "PRODUCT") {
          const data = new FormData(); data.set("image", imageFile);
          const queued = await fetchJson<{ jobId: string }>(`/api/products/${saved.id}/image`, { method: "POST", body: data }, 35_000);
          const completed = await waitForJob(queued.jobId);
          if (typeof completed.result?.imageUrl !== "string") throw new Error("La imagen no pudo confirmarse.");
        } else if (removeExistingImage && selected) {
          await fetchJson(`/api/products/${selected.id}/image`, { method: "DELETE" });
        }
      } catch (error) {
        imageFailure = error instanceof Error ? error.message : "No se pudo procesar la imagen.";
      }
      if (wasCreating && form.type === "PRODUCT") {
        const remembered: RememberedProductValues = { name: form.name, category: form.category, unit: form.unit, stock: form.stock, minStock: form.minStock, trackStock: form.trackStock, showInCatalog: form.showInCatalog, showInSales: form.showInSales, inputs: form.inputs };
        rememberedProduct.current = remembered; setHasRememberedValues(true);
        if (businessId) localStorage.setItem(`centralo:last-product:${businessId}`, JSON.stringify(remembered));
      }
      clearObjectPreview(); setFormOpen(false); await load();
      if (shouldConfigureVariants) { setOpenVariantFormImmediately(true); setVariantProduct({ ...saved, stock: 0, minStock: 0, variants: saved.variants ?? [] }); }
      setConfigureVariantsAfterSave(false);
      setNotice(imageFailure ? `${labels[form.type]} guardado correctamente. La imagen no pudo completarse: ${imageFailure}` : shouldConfigureVariants ? "Producto guardado. Agrega ahora sus variantes o genera todas las combinaciones." : `${labels[form.type]} guardado correctamente.`);
    }
    catch (error) { setMessage(error instanceof Error ? error.message : "Error al guardar"); }
    finally { setSaving(false); }
  }
  function setRecipe(inputId: string, checked: boolean) {
    setForm((current) => ({ ...current, inputs: checked ? [...current.inputs, { inputId, quantity: 1 }] : current.inputs.filter((item) => item.inputId !== inputId) }));
  }
  function setRecipeQuantity(inputId: string, quantity: number) {
    setForm((current) => ({ ...current, inputs: current.inputs.map((item) => item.inputId === inputId ? { ...item, quantity } : item) }));
  }
  function openStock(product: Product) { setSelected(product); setStockForm({ type: "IN", quantity: 1, note: "", unitCost: product.cost, supplierId: "" }); setMessage(""); setStockOpen(true); }
  async function saveStock(event: FormEvent) {
    event.preventDefault(); if (!selected) return; setSaving(true); setMessage("");
    try { await fetchJson("/api/inventory/movements", jsonRequest("POST", { ...stockForm, productId: selected.id })); setStockOpen(false); await load(); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Error al ajustar stock"); }
    finally { setSaving(false); }
  }
  async function showHistory(product: Product) {
    setSelected(product); setHistoryOpen(true); setMovements([]);
    try { setMovements(await fetchJson<Movement[]>(`/api/inventory/movements?productId=${encodeURIComponent(product.id)}`)); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Error al cargar movimientos"); }
  }
  async function archive(product: Product) {
    if (!confirm(`¿Eliminar ${product.name}? Se archivará y su historial se conservará.`)) return;
    try { await fetchJson(`/api/products/${product.id}`, jsonRequest("DELETE")); await load(); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Error al eliminar"); }
  }

  const page = mode === "PRODUCT" ? { eyebrow: "Catálogo", title: "Productos y variantes", description: "Precios, variantes e insumos." }
    : mode === "SERVICE" ? { eyebrow: "Catálogo", title: "Servicios", description: "Servicios, precios e insumos." }
    : mode === "INPUT" ? { eyebrow: "Inventario", title: "Insumos", description: "Materiales, existencias y movimientos." }
    : { eyebrow: "Inventario", title: "Inventario", description: "Productos, servicios e insumos." };
  if (loading) return <LoadingState label="Cargando catálogo…"/>;

  return <>
    <PageHeader eyebrow={page.eyebrow} title={page.title} description={page.description} actions={<div className="page-button-group"><ImportXmlLink type={mode === "ALL" ? defaultType : mode}/>{mode !== "SERVICE" && permitted("INPUT") && <AccessControl permission="catalog.create"><button className="button secondary" onClick={() => openNew("INPUT")}><FlaskConical size={18}/>Nuevo insumo</button></AccessControl>}<AccessControl permission="catalog.create"><button className="button primary" onClick={() => openNew(mode === "ALL" ? defaultType : mode)}><Plus size={18}/>Nuevo {labels[mode === "ALL" ? defaultType : mode].toLowerCase()}</button></AccessControl></div>}/>
    {message && !formOpen && !stockOpen && <div className="alert danger">{message}</div>}
    {notice && !formOpen && !stockOpen && <div className="alert success">{notice}</div>}
    <section className="summary-strip"><div className="products-only"><Boxes size={20}/><span><strong>{products.filter((p) => p.type === "PRODUCT").length}</strong> productos</span></div><div className="services-only"><Wrench size={20}/><span><strong>{products.filter((p) => p.type === "SERVICE").length}</strong> servicios</span></div><div className="products-only"><FlaskConical size={20}/><span><strong>{inputs.length}</strong> insumos</span></div><div className={lowCount ? "warning-text" : ""}><TriangleAlert size={20}/><span><strong>{lowCount}</strong> por reponer</span></div></section>
    <section className="toolbar"><label className="search-box"><Search size={18}/><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar por nombre, SKU o categoría…"/></label>{mode === "ALL" && <div className="filter-tabs">{(["ALL","PRODUCT","SERVICE","INPUT"] as const).filter((value) => value === "ALL" || permitted(value)).map((value) => <button key={value} className={filter === value ? "active" : ""} onClick={() => setFilter(value)}>{value === "ALL" ? "Todos" : `${labels[value]}s`}</button>)}</div>}</section>
    {shown.length ? <div className="data-surface"><table className="data-table"><thead><tr><th>Producto</th><th>Tipo</th><th>Costo / precio base</th><th>Inventario</th><th>Configuración</th><th aria-label="Acciones"/></tr></thead><tbody>{shown.map((product) => { const low = !product.variants.length && product.trackStock && product.stock <= product.minStock; const variantStock = product.variants.reduce((sum, variant) => sum + (variant.trackStock ? variant.stock : 0), 0); return <tr key={product.id}><td data-label="Producto"><div className="primary-cell">{product.type === "PRODUCT" ? <ProductImage src={product.imageUrl} name={product.name} className="product-thumb" zoomable/> : <span className={`product-glyph ${product.type === "SERVICE" ? "service" : ""}`}>{product.type === "INPUT" ? <FlaskConical size={18}/> : <Wrench size={18}/>}</span>}<div><strong>{product.name}</strong><small>{product.sku}{product.brand ? ` · ${product.brand}` : ""}{product.category ? ` · ${product.category}` : ""}</small></div></div></td><td data-label="Tipo"><span className="tag">{labels[product.type]}</span></td><td className="catalog-price-cell" data-label="Costo / precio"><small className="muted">Costo {formatMoney(product.cost)}</small>{product.type !== "INPUT" && <strong>{formatMoney(product.price)}</strong>}</td><td data-label="Inventario">{product.variants.length ? <span><strong>{variantStock}</strong><small className="block">en {product.variants.length} variantes</small></span> : product.trackStock ? <span className={`stock-badge ${low ? "danger" : "good"}`}>{product.stock} {product.unit}{low && <TriangleAlert size={13}/>}</span> : <span className="muted">No aplica</span>}</td><td data-label="Configuración"><small className="muted">{product.variants.length ? `${product.variants.length} variantes internas` : product.inputs.length ? product.inputs.map((input) => `${input.quantity} ${input.unit} ${input.name}`).join(" · ") : "Sin variantes"}</small></td><td className="row-actions"><AccessControl permission="catalog.update"><button title="Editar información general" onClick={() => edit(product)}><Edit3 size={17}/></button></AccessControl>{product.type === "PRODUCT" && <button title="Administrar variantes" onClick={() => setVariantProduct(product)}><Layers3 size={17}/></button>}{product.trackStock && !product.variants.length && <><AccessControl permission="inventory.create"><button title="Movimiento de stock" onClick={() => openStock(product)}><SlidersHorizontal size={17}/></button></AccessControl><button title="Historial" onClick={() => void showHistory(product)}><History size={17}/></button></>}<AccessControl permission="catalog.delete"><button title="Eliminar" className="danger-action" onClick={() => void archive(product)}><Trash2 size={17}/></button></AccessControl></td></tr>; })}</tbody></table></div> : <EmptyState icon={PackageOpen} title="No encontramos referencias" description="Cambia la búsqueda o crea una nueva referencia."/>}

    <Modal open={formOpen} onClose={() => { clearObjectPreview(); setConfigureVariantsAfterSave(false); setFormOpen(false); }} title={selected ? `Editar ${labels[form.type].toLowerCase()}` : `Nuevo ${labels[form.type].toLowerCase()}`} description="Los cambios de stock quedan registrados automáticamente." size="wide"><form className="form-grid" onSubmit={save}>{message && <div className="alert danger span-2">{message}</div>}<label className="field"><span>Tipo *</span><select value={form.type} onChange={(event) => { clearObjectPreview(); setImageFile(null); setImagePreview(null); setRemoveExistingImage(false); setConfigureVariantsAfterSave(false); setForm(newForm(event.target.value as ReferenceType)); }} disabled={!!selected}>{permitted("PRODUCT") && <option value="PRODUCT">Producto</option>}{permitted("SERVICE") && <option value="SERVICE">Servicio</option>}{permitted("INPUT") && <option value="INPUT">Insumo</option>}</select></label><label className="field"><span>SKU automático</span><input value={selected?.sku ?? "Se asignará al guardar"} readOnly disabled/></label><label className="field span-2"><span>Nombre *</span><input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required/></label>{form.type === "SERVICE" && role === "ADMIN" && <section className="span-2 agenda-bond">{consentRequirements !== null ? <RequirementsEditor value={consentRequirements} onChange={setConsentRequirements}/> : <><h3>Documentos y consentimientos del servicio</h3>{consentError ? <div className="alert danger" role="alert">{consentError}<button type="button" className="button secondary" onClick={()=>setConsentRetry(n=>n+1)}>Reintentar carga de documentos</button></div> : <p role="status">Cargando documentos disponibles…</p>}</>}</section>}
      {form.type === "PRODUCT" && <div className="product-image-field span-2"><ProductImage src={imagePreview} name={form.name || "Producto"} className="product-image-preview"/><div><strong>Imagen principal</strong><p>JPG, PNG o WebP de máximo 5 MB. Se ajustará y comprimirá automáticamente.</p><div><label className="button secondary image-picker"><Camera size={17}/>{imagePreview ? "Cambiar imagen" : "Subir imagen"}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => chooseImage(event.target.files?.[0])}/></label>{imagePreview && <AccessControl permission="catalog.delete"><button type="button" className="button subtle danger-action" onClick={removeImage}><Trash2 size={16}/>Eliminar imagen</button></AccessControl>}</div></div></div>}
      {form.type === "PRODUCT" && <div className="span-2 visibility-options"><label className="check-row"><input type="checkbox" checked={form.showInCatalog} onChange={(event) => setForm({ ...form, showInCatalog: event.target.checked })}/><span>Mostrar en catálogo</span></label><label className="check-row"><input type="checkbox" checked={form.showInSales} onChange={(event) => setForm({ ...form, showInSales: event.target.checked })}/><span>Mostrar en ventas</span></label></div>}
      <label className="field"><span>Categoría</span><input value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}/></label><label className="field"><span>Marca</span><input value={form.brand} onChange={(event) => setForm({ ...form, brand: event.target.value })}/></label><label className="field"><span>Unidad de medida</span><input value={form.unit} onChange={(event) => setForm({ ...form, unit: event.target.value })}/></label><label className="field"><span>Código de barras general</span><input value={form.barcode} onChange={(event) => setForm({ ...form, barcode: event.target.value })}/></label>{form.type === "PRODUCT" && <><label className="field span-2"><span>Descripción general</span><textarea maxLength={280} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="Las variantes la heredarán por defecto"/></label><label className="field span-2"><span>Características generales</span><textarea maxLength={2000} value={form.features} onChange={(event) => setForm({ ...form, features: event.target.value })} placeholder="Materiales, cuidados, contenido u otras características compartidas"/></label></>}<label className="field"><span>Costo base</span><input type="number" min="0" step="0.01" value={form.cost} onChange={(event) => setForm({ ...form, cost: Number(event.target.value) })}/></label>{form.type !== "INPUT" && <label className="field"><span>Precio base *</span><input type="number" min="0" step="0.01" value={form.price} onChange={(event) => setForm({ ...form, price: Number(event.target.value) })} required/></label>}{form.type === "PRODUCT" && <><label className="field"><span>Impuesto base (%)</span><input type="number" min="0" max="100" step="0.01" value={form.taxRate} onChange={(event) => setForm({ ...form, taxRate: Number(event.target.value) })}/></label><label className="field"><span>Peso base</span><input type="number" min="0" step="0.001" value={form.weight ?? ""} onChange={(event) => setForm({ ...form, weight: event.target.value ? Number(event.target.value) : null })}/></label></>}
      {form.type === "PRODUCT" && !selected && <div className={`variant-intent span-2 ${configureVariantsAfterSave ? "selected" : ""}`}><Layers3 size={21}/><span><strong>{configureVariantsAfterSave ? "Se añadirá una variante después de guardar" : "¿El producto tiene variantes?"}</strong><small>Ejemplos: sabor, color, talla o presentación. Primero se guarda el producto padre para conservar correctamente la relación por ID.</small></span>{configureVariantsAfterSave ? <button type="button" className="button subtle small" onClick={() => setConfigureVariantsAfterSave(false)}>Cancelar variante</button> : <button type="button" className="button secondary small" onClick={() => setConfigureVariantsAfterSave(true)}><Plus size={15}/>Añadir variante</button>}</div>}
      {form.type === "PRODUCT" && selected && <div className="variant-intent span-2 selected"><Layers3 size={21}/><span><strong>{selected.variants.length ? `${selected.variants.length} variantes configuradas` : "Este producto aún no tiene variantes"}</strong><small>Las variantes heredan los datos generales y pueden reemplazar precio, costo, imagen, descripción, impuestos, peso, receta e inventario.</small></span><div className="variant-intent-actions"><button type="button" className="button secondary small" onClick={() => { clearObjectPreview(); setFormOpen(false); setOpenVariantFormImmediately(false); setVariantProduct(selected); }}>Administrar</button><button type="button" className="button primary small" onClick={() => { clearObjectPreview(); setFormOpen(false); setOpenVariantFormImmediately(true); setVariantProduct(selected); }}><Plus size={15}/>Añadir variante</button></div></div>}
      {form.type !== "SERVICE" && <><label className="check-row span-2"><input type="checkbox" checked={form.trackStock} onChange={(event) => setForm({ ...form, trackStock: event.target.checked })}/><span>{configureVariantsAfterSave ? "Controlar inventario individual en cada variante" : "Manejar stock propio para esta referencia"}</span></label>{form.trackStock && !configureVariantsAfterSave && <><label className="field"><span>Stock actual</span><input type="number" min="0" step="0.01" value={form.stock} onChange={(event) => setForm({ ...form, stock: Number(event.target.value) })}/></label><label className="field"><span>Stock mínimo</span><input type="number" min="0" step="0.01" value={form.minStock} onChange={(event) => setForm({ ...form, minStock: Number(event.target.value) })}/></label></>}{form.trackStock && configureVariantsAfterSave && <p className="section-help span-2">El stock y el mínimo se definirán por separado al crear cada variante. El producto principal se guardará sin existencias propias.</p>}</>}
      {form.type !== "INPUT" && <fieldset className="recipe-fieldset span-2"><legend>Insumos consumidos por cada venta</legend>{inputs.length ? <><div className="recipe-grid">{inputs.map((input) => { const configured = form.inputs.find((item) => item.inputId === input.id); return <div key={input.id}><label className="check-row"><input type="checkbox" checked={!!configured} onChange={(event) => setRecipe(input.id, event.target.checked)}/><span>{input.name} <small>({input.unit})</small></span></label>{configured && <input aria-label={`Cantidad de ${input.name}`} type="number" min="0.001" step="0.001" value={configured.quantity} onChange={(event) => setRecipeQuantity(input.id, Number(event.target.value))}/>}</div>; })}</div><div className="context-create-action"><a className="button secondary small" href="/insumos/nuevo"><FlaskConical size={15}/>Crear insumo</a></div></> : <div className="context-empty"><FlaskConical size={25}/><p>Primero debes crear los insumos para poder configurar una receta.</p><a className="button primary small" href="/insumos/nuevo"><Plus size={15}/>Crear insumo</a></div>}</fieldset>}

      <div className="form-actions span-2">{!selected && form.type === "PRODUCT" && hasRememberedValues && <button type="button" className="button subtle" onClick={clearRememberedValues} disabled={saving}>Limpiar valores anteriores</button>}<button type="button" className="button secondary" onClick={() => { clearObjectPreview(); setConfigureVariantsAfterSave(false); setFormOpen(false); }}>Cancelar</button><button className="button primary" disabled={saving || (form.type === "SERVICE" && role === "ADMIN" && consentRequirements === null)}>{saving ? "Guardando…" : configureVariantsAfterSave ? "Guardar y configurar variantes" : "Guardar"}</button></div></form></Modal>

    <Modal open={stockOpen} onClose={() => setStockOpen(false)} title={`Movimiento · ${selected?.name ?? ""}`} description={`Stock actual: ${selected?.stock ?? 0} ${selected?.unit ?? ""}`}><form className="form-grid" onSubmit={saveStock}>{message && <div className="alert danger span-2">{message}</div>}<label className="field span-2"><span>Operación *</span><select value={stockForm.type} onChange={(event) => setStockForm({ ...stockForm, type: event.target.value })}><option value="IN">Entrada / abastecimiento</option><option value="OUT">Salida manual</option><option value="ADJUSTMENT">Conteo físico / fijar stock</option></select></label><label className="field"><span>{stockForm.type === "ADJUSTMENT" ? "Nuevo stock" : "Cantidad"} *</span><input type="number" min="0.001" step="0.001" value={stockForm.quantity} onChange={(event) => setStockForm({ ...stockForm, quantity: Number(event.target.value) })} required/></label><label className="field"><span>Costo unitario</span><input type="number" min="0" step="0.01" value={stockForm.unitCost} onChange={(event) => setStockForm({ ...stockForm, unitCost: Number(event.target.value) })}/></label>{stockForm.type === "IN" && <label className="field span-2"><span>Proveedor</span><select value={stockForm.supplierId} onChange={(event) => setStockForm({ ...stockForm, supplierId: event.target.value })}><option value="">Sin proveedor</option>{suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}</select></label>}<label className="field span-2"><span>Motivo o referencia</span><textarea value={stockForm.note} onChange={(event) => setStockForm({ ...stockForm, note: event.target.value })}/></label><div className="form-actions span-2"><button type="button" className="button secondary" onClick={() => setStockOpen(false)}>Cancelar</button><button className="button primary" disabled={saving}>Registrar movimiento</button></div></form></Modal>
    <Modal open={historyOpen} onClose={() => setHistoryOpen(false)} title={`Historial · ${selected?.name ?? ""}`} description="Entradas, salidas y ajustes." size="wide"><div className="timeline">{movements.length ? movements.map((movement) => <article key={movement.id}><span className={`timeline-dot ${movement.quantity < 0 ? "out" : ""}`}/><div><strong>{movement.type.replaceAll("_", " ")}</strong><p>{movement.note ?? "Sin nota"}</p><small>{new Date(movement.createdAt).toLocaleString("es-CO")} · {movement.user?.name ?? "Sistema"}</small></div><b className={movement.quantity < 0 ? "negative" : "positive"}>{movement.quantity > 0 ? "+" : ""}{movement.quantity}</b><span className="timeline-stock">{movement.stockBefore} → {movement.stockAfter}</span></article>) : <p className="muted">Aún no hay movimientos para esta referencia.</p>}</div></Modal>
    <ProductVariantsManager product={variantProduct} startCreating={openVariantFormImmediately} onClose={() => { setVariantProduct(null); setOpenVariantFormImmediately(false); }} onChanged={async () => { setOpenVariantFormImmediately(false); await load(true); }}/>
  </>;
}
