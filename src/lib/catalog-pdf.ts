import PDFDocument from "pdfkit";
import path from "node:path";
import sharp from "sharp";
import { readTenantMedia } from "./media";

export type CatalogPdfBusiness = {
  id: string;
  name: string;
  currency: string;
  timezone: string;
  logoPath: string | null;
};

export type CatalogPdfProduct = {
  id: string;
  name: string;
  sku: string;
  category: string | null;
  description: string | null;
  imagePath: string | null;
  imagePaths?: string[];
  price: number;
  originalPrice: number;
  discountPercent: number | null;
  stock: number;
  trackStock: boolean;
  parentName: string | null;
  isVariant: boolean;
  usesParentPrice: boolean;
  isCombo?: boolean;
};

async function pdfReadyImage(businessId: string, imagePath: string | null, width = 900) {
  if (!imagePath) return null;
  try {
    const source = await readTenantMedia(businessId, imagePath);
    return await sharp(source)
      .resize({ width, height: width, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 80, mozjpeg: true })
      .toBuffer();
  } catch {
    return null;
  }
}

async function pdfReadyComposition(businessId: string, imagePaths: string[] = []) {
  const sources = [...new Set(imagePaths)].slice(0, 4);
  if (!sources.length) return null;
  const loadedTiles = await Promise.all(sources.map(async (imagePath) => {
    try { return await sharp(await readTenantMedia(businessId, imagePath)).resize(450, 450, { fit: "cover" }).jpeg({ quality: 80 }).toBuffer(); }
    catch { return null; }
  }));
  const tiles: Buffer[] = [];
  for (const image of loadedTiles) if (image) tiles.push(image);
  if (!tiles.length) return null;
  const positions = tiles.length === 1 ? [[225, 225]] : tiles.length === 2 ? [[0, 225], [450, 225]] : tiles.length === 3 ? [[0, 0], [450, 0], [450, 450]] : [[0, 0], [450, 0], [0, 450], [450, 450]];
  return sharp({ create: { width: 900, height: 900, channels: 3, background: "#e7f1ed" } }).composite(tiles.map((input, index) => ({ input, left: positions[index][0], top: positions[index][1] }))).jpeg({ quality: 82 }).toBuffer();
}

function money(value: number, currency: string) {
  return new Intl.NumberFormat("es-CO", { style: "currency", currency, maximumFractionDigits: 0 }).format(value);
}

export async function createCatalogPdf(business: CatalogPdfBusiness, products: CatalogPdfProduct[], category: string | null) {
  const logo = await pdfReadyImage(business.id, business.logoPath, 500);
  const document = new PDFDocument({ size: "A4", margin: 0, bufferPages: true, info: { Title: `Catálogo · ${business.name}`, Author: business.name, Subject: "Catálogo de productos y precios actuales" } });
  document.registerFont("NotoSans", path.join(process.cwd(), "node_modules", "@fontsource", "noto-sans", "files", "noto-sans-latin-400-normal.woff"));
  document.registerFont("NotoSansBold", path.join(process.cwd(), "node_modules", "@fontsource", "noto-sans", "files", "noto-sans-latin-700-normal.woff"));
  const chunks: Buffer[] = [];
  const completion = new Promise<Buffer>((resolve, reject) => {
    document.on("data", (chunk: Buffer) => chunks.push(chunk));
    document.on("end", () => resolve(Buffer.concat(chunks)));
    document.on("error", reject);
  });

  const pageWidth = 595.28;
  const margin = 42;
  const gap = 14;
  const cardWidth = (pageWidth - margin * 2 - gap) / 2;
  const cardHeight = 205;
  const startY = 142;

  function drawHeader(firstPage: boolean) {
    document.rect(0, 0, pageWidth, 116).fill("#0d5145");
    if (firstPage) {
      if (logo) document.save().roundedRect(margin, 26, 64, 64, 12).clip().image(logo, margin, 26, { fit: [64, 64], align: "center", valign: "center" }).restore();
      else {
        document.roundedRect(margin, 26, 64, 64, 12).fill("#d9eee7");
        document.fillColor("#0d5145").font("NotoSansBold").fontSize(24).text(business.name.slice(0, 1).toUpperCase(), margin, 43, { width: 64, align: "center" });
      }
    }
    const textX = firstPage ? margin + 82 : margin;
    document.fillColor("#d7eee7").font("NotoSansBold").fontSize(9).text("CATÁLOGO DE PRODUCTOS", textX, 27, { characterSpacing: 1.3 });
    document.fillColor("#ffffff").font("NotoSansBold").fontSize(firstPage ? 24 : 19).text(business.name, textX, 44, { width: pageWidth - textX - margin, ellipsis: true });
    const subtitle = category ? `Categoría: ${category}` : "Todos los productos activos";
    document.fillColor("#b9d8cf").font("NotoSans").fontSize(9).text(subtitle, textX, firstPage ? 78 : 73);
  }

  function drawPlaceholder(x: number, y: number, name: string) {
    document.roundedRect(x, y, cardWidth - 20, 82, 8).fill("#e7f1ed");
    document.fillColor("#126b5a").font("NotoSansBold").fontSize(24).text(name.slice(0, 1).toUpperCase(), x, y + 26, { width: cardWidth - 20, align: "center" });
  }

  function drawCard(product: CatalogPdfProduct & { pdfImage: Buffer | null }, index: number) {
    const column = index % 2;
    const row = Math.floor((index % 6) / 2);
    const x = margin + column * (cardWidth + gap);
    const y = startY + row * (cardHeight + 8);
    document.roundedRect(x, y, cardWidth, cardHeight, 11).fillAndStroke("#ffffff", "#dce5e1");
    if (product.pdfImage) document.image(product.pdfImage, x + 10, y + 10, { fit: [cardWidth - 20, 82], align: "center", valign: "center" });
    else drawPlaceholder(x + 10, y + 10, product.name);

    const textX = x + 12;
    const textWidth = cardWidth - 24;
    const displayName = product.parentName ? `${product.parentName} · ${product.name}` : product.name;
    document.fillColor("#60706a").font("NotoSansBold").fontSize(7.5).text((product.category ?? "Sin categoría").toUpperCase(), textX, y + 102, { width: textWidth, ellipsis: true, characterSpacing: .45 });
    document.fillColor("#17231f").font("NotoSansBold").fontSize(11.5).text(displayName, textX, y + 117, { width: textWidth, height: 29, ellipsis: true });
    if (product.description) document.fillColor("#68766f").font("NotoSans").fontSize(7.8).text(product.description, textX, y + 147, { width: textWidth, height: 22, ellipsis: true, lineGap: 1 });
    else document.fillColor("#8a9691").font("NotoSans").fontSize(7.5).text(product.isVariant ? "Variante disponible" : `Código ${product.sku}`, textX, y + 149, { width: textWidth });
    if (product.price < product.originalPrice) document.fillColor("#7d8984").font("NotoSans").fontSize(7).text(`${money(product.originalPrice, business.currency)}${product.discountPercent ? ` · -${product.discountPercent}%` : ""}`, textX, y + 168, { width: textWidth * .62, strike: true, ellipsis: true });
    document.fillColor("#126b5a").font("NotoSansBold").fontSize(14).text(money(product.price, business.currency), textX, y + 180, { width: textWidth * .62, ellipsis: true });
    const stockLabel = product.trackStock ? `${product.stock} disponibles` : "Disponible";
    document.fillColor("#66736e").font("NotoSans").fontSize(7).text(stockLabel, textX + textWidth * .62, y + 183, { width: textWidth * .38, align: "right", ellipsis: true });
  }

  drawHeader(true);
  if (!products.length) {
    document.fillColor("#17231f").font("NotoSansBold").fontSize(18).text("No hay productos para mostrar", margin, 260, { width: pageWidth - margin * 2, align: "center" });
    document.fillColor("#68766f").font("NotoSans").fontSize(10).text("Cambia los filtros o agrega productos activos al catálogo.", margin, 292, { width: pageWidth - margin * 2, align: "center" });
  } else {
    for (let index = 0; index < products.length; index += 1) {
      if (index > 0 && index % 6 === 0) {
        document.addPage();
        drawHeader(false);
      }
      const product = products[index];
      drawCard({ ...product, pdfImage: product.imagePath ? await pdfReadyImage(business.id, product.imagePath) : await pdfReadyComposition(business.id, product.imagePaths) }, index);
    }
  }

  const range = document.bufferedPageRange();
  const generated = new Intl.DateTimeFormat("es-CO", { dateStyle: "medium", timeZone: business.timezone }).format(new Date());
  for (let pageIndex = range.start; pageIndex < range.start + range.count; pageIndex += 1) {
    document.switchToPage(pageIndex);
    document.moveTo(margin, 808).lineTo(pageWidth - margin, 808).strokeColor("#dce5e1").lineWidth(.6).stroke();
    document.fillColor("#75827d").font("NotoSans").fontSize(7.5).text(`Precios vigentes al ${generated}`, margin, 817, { width: 260 });
    document.text(`Página ${pageIndex + 1} de ${range.count}`, pageWidth - margin - 130, 817, { width: 130, align: "right" });
  }

  document.end();
  return completion;
}
