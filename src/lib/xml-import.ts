import { AppError } from "./errors";

export const importTypes = ["PRODUCT", "SERVICE", "INPUT", "CUSTOMER", "SUPPLIER", "EXPENSE", "PROMOTION"] as const;
export type ImportType = typeof importTypes[number];

const definitions: Record<ImportType, { root: string; row: string; label: string; fields: Record<string, string> }> = {
  PRODUCT: { root: "productos", row: "producto", label: "Productos", fields: { nombre: "Camiseta deportiva", sku: "", categoria: "Ropa", marca: "Marca", codigo_barras: "", descripcion: "Descripción", unidad_medida: "unidad", costo: "30000", precio: "50000", impuesto: "0", stock_actual: "0", stock_minimo: "0", controlar_stock: "true", mostrar_catalogo: "true", mostrar_ventas: "true", proveedor: "", sku_proveedor: "" } },
  SERVICE: { root: "servicios", row: "servicio", label: "Servicios", fields: { nombre: "Servicio ejemplo", sku: "", categoria: "Servicios", descripcion: "Descripción", costo: "0", precio: "50000", impuesto: "0", mostrar_catalogo: "false", mostrar_ventas: "true" } },
  INPUT: { root: "insumos", row: "insumo", label: "Insumos", fields: { nombre: "Insumo ejemplo", sku: "", categoria: "Materia prima", unidad_medida: "unidad", costo: "1000", stock_actual: "100", stock_minimo: "10", controlar_stock: "true", proveedor: "", sku_proveedor: "" } },
  CUSTOMER: { root: "clientes", row: "cliente", label: "Clientes", fields: { nombre: "Cliente ejemplo", telefono: "3000000000", correo: "cliente@ejemplo.com", documento: "", notas: "" } },
  SUPPLIER: { root: "proveedores", row: "proveedor", label: "Proveedores", fields: { nombre: "Proveedor ejemplo", telefono: "3000000000", correo: "proveedor@ejemplo.com", notas: "" } },
  EXPENSE: { root: "gastos", row: "gasto", label: "Gastos", fields: { categoria: "Servicios", descripcion: "Energía", valor: "120000", fecha: "2026-09-14", proveedor: "", metodo_pago: "TRANSFER", recurrente: "false", notas: "" } },
  PROMOTION: { root: "promociones", row: "promocion", label: "Promociones", fields: { nombre: "Promoción ejemplo", tipo: "PERCENTAGE", porcentaje: "10", precio_fijo: "", fecha_inicio: "2026-09-14T08:00:00-05:00", fecha_fin: "2026-09-30T23:59:59-05:00", activo: "true", aplicar_variantes: "false", productos_sku: "PROD-000001" } },
};

export function importTypeLabel(type: ImportType) { return definitions[type].label; }
export function assertImportType(value: string): ImportType { if (!importTypes.includes(value as ImportType)) throw new AppError("Tipo de importación inválido.", 422, "INVALID_IMPORT_TYPE"); return value as ImportType; }

function escapeXml(value: string) { return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&apos;"); }
function decodeXml(value: string) { return value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&quot;", '"').replaceAll("&apos;", "'").replaceAll("&amp;", "&").trim(); }
function tagPattern(tag: string, flags = "i") { return new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}\\s*>`, flags); }

export function xmlTemplate(type: ImportType) {
  const definition = definitions[type];
  const fields = Object.entries(definition.fields).map(([name, value]) => `    <${name}>${escapeXml(value)}</${name}>`).join("\n");
  const variants = type === "PRODUCT" ? `\n    <variantes>\n      <variante>\n        <nombre>Azul M</nombre>\n        <sku></sku>\n        <codigo_barras></codigo_barras>\n        <atributos>\n          <atributo><nombre>Color</nombre><valor>Azul</valor></atributo>\n          <atributo><nombre>Talla</nombre><valor>M</valor></atributo>\n        </atributos>\n        <costo></costo>\n        <precio></precio>\n        <impuesto></impuesto>\n        <peso></peso>\n        <stock_actual>5</stock_actual>\n        <stock_minimo>1</stock_minimo>\n        <controlar_stock>true</controlar_stock>\n        <activo>true</activo>\n      </variante>\n    </variantes>` : "";
  return `<?xml version="1.0" encoding="UTF-8"?>\n<${definition.root}>\n  <${definition.row}>\n${fields}${variants}\n  </${definition.row}>\n</${definition.root}>\n`;
}

export function parseXmlRows(type: ImportType, xml: string) {
  if (Buffer.byteLength(xml, "utf8") > 2 * 1024 * 1024) throw new AppError("El XML no puede superar 2 MB.", 413, "IMPORT_TOO_LARGE");
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new AppError("El XML contiene declaraciones no permitidas.", 422, "UNSAFE_XML");
  const definition = definitions[type];
  const root = tagPattern(definition.root).exec(xml)?.[1];
  if (root == null) throw new AppError(`La raíz del XML debe ser <${definition.root}>.`, 422, "INVALID_XML_ROOT");
  const rows = [...root.matchAll(tagPattern(definition.row, "gi"))].map((match) => {
    const row: Record<string, string> = {};
    for (const field of Object.keys(definition.fields)) row[field] = decodeXml(tagPattern(field).exec(match[1])?.[1] ?? "");
    if (type === "PRODUCT") {
      const variantsRoot = tagPattern("variantes").exec(match[1])?.[1] ?? "";
      const variants = [...variantsRoot.matchAll(tagPattern("variante", "gi"))].map((variantMatch) => {
        const value = variantMatch[1];
        const attributesRoot = tagPattern("atributos").exec(value)?.[1] ?? "";
        const attributes = [...attributesRoot.matchAll(tagPattern("atributo", "gi"))].map((attributeMatch) => ({
          name: decodeXml(tagPattern("nombre").exec(attributeMatch[1])?.[1] ?? ""),
          value: decodeXml(tagPattern("valor").exec(attributeMatch[1])?.[1] ?? ""),
        }));
        const field = (name: string) => decodeXml(tagPattern(name).exec(value)?.[1] ?? "");
        return { name: field("nombre"), sku: field("sku"), barcode: field("codigo_barras"), attributes, cost: field("costo"), price: field("precio"), taxRate: field("impuesto"), weight: field("peso"), stock: field("stock_actual"), minStock: field("stock_minimo"), trackStock: field("controlar_stock"), active: field("activo") };
      });
      row.__variants = JSON.stringify(variants);
    }
    return row;
  });
  if (!rows.length) throw new AppError(`El XML no contiene registros <${definition.row}>.`, 422, "EMPTY_XML");
  if (rows.length > 10_000) throw new AppError("El máximo es 10.000 registros por importación.", 422, "TOO_MANY_RECORDS");
  return rows;
}

export function xmlBoolean(value?: string, defaultValue = false) { if (!value) return defaultValue; if (["true", "1", "si", "sí"].includes(value.toLowerCase())) return true; if (["false", "0", "no"].includes(value.toLowerCase())) return false; throw new Error("debe ser true o false"); }
export function xmlNumber(value: string|undefined, field: string, defaultValue = 0) { const parsed = !value ? defaultValue : Number(value); if (!Number.isFinite(parsed)) throw new Error(`${field} debe ser numérico`); return parsed; }
