import { AppError } from "./errors";

export const importTypes = ["PRODUCT", "SERVICE", "INPUT", "CUSTOMER", "SUPPLIER", "EXPENSE", "PROMOTION"] as const;
export type ImportType = typeof importTypes[number];

type Definition = { label: string; fields: Record<string, string> };

const definitions: Record<ImportType, Definition> = {
  PRODUCT: { label: "Productos", fields: { nombre: "Camiseta deportiva", sku: "", categoria: "Ropa", marca: "Marca", codigo_barras: "", descripcion: "Camiseta deportiva unisex", caracteristicas: "", unidad_medida: "unidad", costo: "30000", precio: "50000", impuesto: "0", peso: "", stock_actual: "0", stock_minimo: "0", controlar_stock: "true", mostrar_catalogo: "true", mostrar_ventas: "true", proveedor: "", sku_proveedor: "" } },
  SERVICE: { label: "Servicios", fields: { nombre: "Servicio ejemplo", sku: "", categoria: "Servicios", marca: "", codigo_barras: "", descripcion: "Descripción", caracteristicas: "", unidad_medida: "unidad", costo: "0", precio: "50000", impuesto: "0", peso: "", stock_actual: "0", stock_minimo: "0", controlar_stock: "false", mostrar_catalogo: "false", mostrar_ventas: "true", proveedor: "", sku_proveedor: "" } },
  INPUT: { label: "Insumos", fields: { nombre: "Insumo ejemplo", sku: "", categoria: "Materia prima", marca: "", codigo_barras: "", descripcion: "", caracteristicas: "", unidad_medida: "unidad", costo: "1000", precio: "0", impuesto: "0", peso: "", stock_actual: "100", stock_minimo: "10", controlar_stock: "true", mostrar_catalogo: "false", mostrar_ventas: "false", proveedor: "", sku_proveedor: "" } },
  CUSTOMER: { label: "Clientes", fields: { nombre: "Cliente ejemplo", telefono: "3000000000", correo: "cliente@ejemplo.com", documento: "", notas: "" } },
  SUPPLIER: { label: "Proveedores", fields: { nombre: "Proveedor ejemplo", telefono: "3000000000", correo: "proveedor@ejemplo.com", notas: "" } },
  EXPENSE: { label: "Gastos", fields: { categoria: "Servicios", descripcion: "Energía", valor: "120000", fecha: "2026-09-19", proveedor: "", metodo_pago: "TRANSFER", recurrente: "false", notas: "" } },
  PROMOTION: { label: "Promociones", fields: { nombre: "Promoción ejemplo", tipo: "PERCENTAGE", porcentaje: "10", precio_fijo: "", fecha_inicio: "2026-09-19T08:00:00-05:00", fecha_fin: "2026-09-30T23:59:59-05:00", activo: "true", aplicar_variantes: "false", productos_sku: "PROD-000001" } },
};

const variantFields = {
  variante_nombre: "Azul M",
  variante_sku: "",
  variante_codigo_barras: "",
  variante_atributos: "Color=Azul|Talla=M",
  variante_costo: "",
  variante_precio: "",
  variante_impuesto: "",
  variante_peso: "",
  variante_stock_actual: "5",
  variante_stock_minimo: "1",
  variante_controlar_stock: "true",
  variante_activo: "true",
};

export function importTypeLabel(type: ImportType) { return definitions[type].label; }

export function assertImportType(value: string): ImportType {
  if (!importTypes.includes(value as ImportType)) throw new AppError("Tipo de importación inválido.", 422, "INVALID_IMPORT_TYPE");
  return value as ImportType;
}

function escapeCsv(value: string) {
  return /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

export function csvTemplate(type: ImportType) {
  const definition = definitions[type];
  const headers = [...Object.keys(definition.fields), ...(type === "PRODUCT" ? Object.keys(variantFields) : [])];
  const base = Object.values(definition.fields);
  const rows = type === "PRODUCT"
    ? [
        [...base, ...Object.values(variantFields)],
        [...base, "Roja S", "", "", "Color=Rojo|Talla=S", "", "", "", "", "3", "1", "true", "true"],
      ]
    : [base];
  return `\uFEFF${[headers, ...rows].map((row) => row.map((value) => escapeCsv(String(value))).join(",")).join("\r\n")}\r\n`;
}

function delimiterFor(csv: string) {
  const firstLine = csv.replace(/^\uFEFF/, "").split(/\r?\n/, 1)[0] ?? "";
  let commas = 0; let semicolons = 0; let quoted = false;
  for (let index = 0; index < firstLine.length; index += 1) {
    if (firstLine[index] === '"') {
      if (quoted && firstLine[index + 1] === '"') index += 1;
      else quoted = !quoted;
    } else if (!quoted && firstLine[index] === ",") commas += 1;
    else if (!quoted && firstLine[index] === ";") semicolons += 1;
  }
  return semicolons > commas ? ";" : ",";
}

function parseCsvMatrix(csv: string) {
  const content = csv.replace(/^\uFEFF/, "");
  const delimiter = delimiterFor(content);
  const rows: string[][] = []; let row: string[] = []; let value = ""; let quoted = false;
  for (let index = 0; index < content.length; index += 1) {
    const character = content[index];
    if (quoted) {
      if (character === '"' && content[index + 1] === '"') { value += '"'; index += 1; }
      else if (character === '"') quoted = false;
      else value += character;
      continue;
    }
    if (character === '"' && value === "") { quoted = true; continue; }
    if (character === delimiter) { row.push(value.trim()); value = ""; continue; }
    if (character === "\r" || character === "\n") {
      if (character === "\r" && content[index + 1] === "\n") index += 1;
      row.push(value.trim()); value = "";
      if (row.some((cell) => cell !== "")) rows.push(row);
      row = [];
      continue;
    }
    value += character;
  }
  if (quoted) throw new AppError("El CSV contiene una celda entre comillas sin cerrar.", 422, "INVALID_CSV");
  row.push(value.trim());
  if (row.some((cell) => cell !== "")) rows.push(row);
  return rows;
}

function parseAttributes(value: string) {
  if (!value.trim()) return [];
  return value.split("|").map((entry) => {
    const separator = entry.indexOf("=");
    if (separator <= 0 || separator === entry.length - 1) throw new AppError(`Atributo inválido: “${entry}”. Usa Nombre=Valor y separa varios con |.`, 422, "INVALID_VARIANT_ATTRIBUTES");
    return { name: entry.slice(0, separator).trim(), value: entry.slice(separator + 1).trim() };
  });
}

export function parseCsvRows(type: ImportType, csv: string) {
  if (Buffer.byteLength(csv, "utf8") > 2 * 1024 * 1024) throw new AppError("El CSV no puede superar 2 MB.", 413, "IMPORT_TOO_LARGE");
  const matrix = parseCsvMatrix(csv);
  if (matrix.length < 2) throw new AppError("El CSV debe incluir encabezados y al menos una fila de datos.", 422, "EMPTY_CSV");
  if (matrix.length - 1 > 10_000) throw new AppError("El máximo es 10.000 filas por importación.", 422, "TOO_MANY_RECORDS");
  const headers = matrix[0].map((header) => header.trim().toLocaleLowerCase("es"));
  if (new Set(headers).size !== headers.length) throw new AppError("El CSV contiene encabezados repetidos.", 422, "DUPLICATE_CSV_HEADERS");
  const requiredHeaders = [...Object.keys(definitions[type].fields), ...(type === "PRODUCT" ? Object.keys(variantFields) : [])];
  const missing = requiredHeaders.filter((header) => !headers.includes(header));
  if (missing.length) throw new AppError(`Faltan columnas obligatorias en el CSV: ${missing.join(", ")}.`, 422, "MISSING_CSV_COLUMNS");
  const rawRows = matrix.slice(1).map((cells, index) => Object.fromEntries([...headers.map((header, column) => [header, cells[column] ?? ""]), ["__source_record", String(index + 2)]]));
  if (type !== "PRODUCT") return rawRows;

  const grouped = new Map<string, Record<string, string>>();
  for (const raw of rawRows) {
    const key = raw.sku.trim() ? `sku:${raw.sku.trim()}` : `nombre:${raw.nombre.trim().toLocaleLowerCase("es")}`;
    if (!raw.nombre.trim()) throw new AppError(`La fila ${raw.__source_record} no tiene nombre de producto.`, 422, "MISSING_PRODUCT_NAME");
    let product = grouped.get(key);
    if (!product) {
      product = Object.fromEntries(Object.keys(definitions.PRODUCT.fields).map((field) => [field, raw[field] ?? ""]));
      product.__source_record = raw.__source_record;
      product.__variants = "[]";
      grouped.set(key, product);
    } else {
      const changed = Object.keys(definitions.PRODUCT.fields).find((field) => (product?.[field] ?? "") !== (raw[field] ?? ""));
      if (changed) throw new AppError(`La fila ${raw.__source_record} repite el producto con un valor diferente en “${changed}”.`, 422, "INCONSISTENT_PRODUCT_ROWS");
    }
    const hasVariant = Object.keys(variantFields).some((field) => (raw[field] ?? "").trim() !== "");
    if (hasVariant) {
      const variants = JSON.parse(product.__variants) as Array<Record<string, unknown>>;
      variants.push({
        name: raw.variante_nombre,
        sku: raw.variante_sku,
        barcode: raw.variante_codigo_barras,
        attributes: parseAttributes(raw.variante_atributos),
        cost: raw.variante_costo,
        price: raw.variante_precio,
        taxRate: raw.variante_impuesto,
        weight: raw.variante_peso,
        stock: raw.variante_stock_actual,
        minStock: raw.variante_stock_minimo,
        trackStock: raw.variante_controlar_stock,
        active: raw.variante_activo,
        sourceRecord: Number(raw.__source_record),
      });
      product.__variants = JSON.stringify(variants);
    }
  }
  return [...grouped.values()];
}

export function csvBoolean(value?: string, defaultValue = false) {
  if (!value) return defaultValue;
  if (["true", "1", "si", "sí"].includes(value.toLowerCase())) return true;
  if (["false", "0", "no"].includes(value.toLowerCase())) return false;
  throw new Error("debe ser true o false");
}

export function csvNumber(value: string | undefined, field: string, defaultValue = 0) {
  const normalized = value?.trim().replace(/\s/g, "") ?? "";
  const parsed = !normalized ? defaultValue : Number(normalized);
  if (!Number.isFinite(parsed)) throw new Error(`${field} debe ser numérico`);
  return parsed;
}
