"use client";

import { FormEvent, useState } from "react";
import { CheckCircle2, Download, FileSpreadsheet, Upload } from "lucide-react";
import { fetchJson } from "@/lib/client";
import type { ImportType } from "@/lib/csv-import";
import { PageHeader } from "./PageHeader";

const types = [
  ["PRODUCT", "Productos"], ["SERVICE", "Servicios"], ["CUSTOMER", "Clientes"], ["SUPPLIER", "Proveedores"], ["INPUT", "Insumos"], ["EXPENSE", "Gastos"], ["PROMOTION", "Promociones"],
] as const;
type Preview = { id: string; type: string; totalRecords: number; validRecords: number; errorRecords: number; records: Array<{ sourceRecord: number; data: Record<string, unknown> }>; errors: Array<{ record: number; item?: string; field?: string; message: string }>; expiresAt: string };

export function ImportManager({ initialType = "PRODUCT" }: { initialType?: ImportType }) {
  const [type, setType] = useState<ImportType>(initialType); const [file, setFile] = useState<File|null>(null); const [preview, setPreview] = useState<Preview|null>(null); const [loading, setLoading] = useState(false); const [error, setError] = useState(""); const [message, setMessage] = useState("");
  async function inspect(event: FormEvent) { event.preventDefault(); if (!file) { setError("Selecciona un archivo CSV."); return; } setLoading(true); setError(""); setMessage(""); try { const data = new FormData(); data.set("type", type); data.set("file", file); setPreview(await fetchJson<Preview>("/api/imports/preview", { method: "POST", body: data })); } catch (caught) { setError(caught instanceof Error ? caught.message : "No se pudo validar el CSV."); } finally { setLoading(false); } }
  async function confirm() { if (!preview) return; setLoading(true); setError(""); try { const result = await fetchJson<{ imported: number }>(`/api/imports/${preview.id}/confirm`, { method: "POST" }); setMessage(`Importación completada: ${result.imported} registros creados.`); setPreview(null); setFile(null); } catch (caught) { setError(caught instanceof Error ? caught.message : "No se pudo confirmar la importación."); } finally { setLoading(false); } }
  return <>
    <PageHeader eyebrow="Carga masiva" title="Importar datos" description="Valida un CSV, revisa la vista previa y confirma únicamente cuando los datos estén correctos."/>
    {error && <div className="alert danger">{error}</div>}{message && <div className="alert success"><CheckCircle2 size={18}/>{message}</div>}
    <section className="data-surface import-panel"><form className="form-grid" onSubmit={inspect}>
      <label className="field"><span>Tipo de importación</span><select value={type} onChange={(event) => { setType(event.target.value as ImportType); setPreview(null); }}>{types.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <div className="field"><span>Plantilla compatible</span><a className="button secondary" href={`/api/imports/template?type=${type}`}><Download size={17}/>Descargar formato CSV</a></div>
      <label className="csv-file span-2"><FileSpreadsheet size={28}/><span><strong>{file?.name ?? "Selecciona el archivo CSV"}</strong><small>Máximo 2 MB y 1.000 filas por lote. Se aceptan separadores coma o punto y coma.</small></span><input type="file" accept="text/csv,application/csv,application/vnd.ms-excel,.csv" onChange={(event) => { setFile(event.target.files?.[0] ?? null); setPreview(null); }}/></label>
      <div className="form-actions span-2"><button className="button primary" disabled={loading || !file}><Upload size={17}/>{loading ? "Validando…" : "Validar y previsualizar"}</button></div>
    </form></section>
    {preview && <section className="import-preview"><div className="metric-grid import-metrics"><article><span>Encontrados</span><strong>{preview.totalRecords}</strong></article><article><span>Válidos</span><strong>{preview.validRecords}</strong></article><article><span>Con errores</span><strong>{preview.errorRecords}</strong></article></div>
      {preview.errors.length > 0 && <div className="data-surface"><h3>Errores encontrados</h3><div className="import-errors">{preview.errors.map((item, index) => <p key={`${item.record}:${item.field}:${index}`}><strong>Fila {item.record}{item.item ? ` · ${item.item}` : ""}{item.field ? ` · ${item.field}` : ""}:</strong> {item.message}</p>)}</div></div>}
      {preview.records.length > 0 && <div className="data-surface"><h3>Registros listos</h3><div className="import-records">{preview.records.slice(0, 100).map((item) => <article key={item.sourceRecord}><strong>Fila {item.sourceRecord}</strong><dl>{Object.entries(item.data).filter(([key]) => key !== "inputs" && key !== "productIds" && key !== "variantIds").map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value == null ? "—" : typeof value === "object" ? JSON.stringify(value) : String(value)}</dd></div>)}</dl></article>)}</div>{preview.records.length > 100 && <p>Se muestran los primeros 100 registros.</p>}</div>}
      <div className="form-actions"><button type="button" className="button secondary" disabled={loading} onClick={() => setPreview(null)}>Cancelar</button><button type="button" className="button primary" disabled={loading || !preview.validRecords} onClick={() => void confirm()}>{loading ? "Importando…" : `Confirmar ${preview.validRecords} registros`}</button></div>
    </section>}
  </>;
}
