import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { AppError } from "./errors";

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const ACCEPTED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

const storageRoot = path.resolve(process.cwd(), "storage");
const acceptedTypes = new Set<string>(ACCEPTED_IMAGE_TYPES);
const acceptedFormats = new Set(["jpeg", "png", "webp"]);

function safeSegment(value: string) {
  if (!/^[a-zA-Z0-9_-]+$/.test(value)) throw new AppError("Ruta de imagen inválida.", 422, "INVALID_IMAGE_PATH");
  return value;
}

export function resolveMediaPath(relativePath: string) {
  const absolutePath = path.resolve(storageRoot, relativePath);
  if (!absolutePath.startsWith(`${storageRoot}${path.sep}`)) throw new AppError("Ruta de imagen inválida.", 422, "INVALID_IMAGE_PATH");
  return absolutePath;
}

function resolveTenantMediaPath(businessId: string, relativePath: string) {
  const tenantRoot = path.resolve(storageRoot, "businesses", safeSegment(businessId));
  const absolutePath = resolveMediaPath(relativePath);
  if (!absolutePath.startsWith(`${tenantRoot}${path.sep}`)) throw new AppError("La imagen no pertenece al negocio.", 403, "FORBIDDEN_IMAGE");
  return absolutePath;
}

export async function readTenantMedia(businessId: string, relativePath: string) {
  return readFile(resolveTenantMediaPath(businessId, relativePath));
}

export async function removeTenantMedia(businessId: string, relativePath: string | null | undefined) {
  if (!relativePath) return;
  try {
    const absolutePath = resolveTenantMediaPath(businessId, relativePath);
    await rm(absolutePath, { force: true });
    await rm(path.dirname(absolutePath)).catch(() => undefined);
    await rm(path.dirname(path.dirname(absolutePath))).catch(() => undefined);
  }
  catch { /* A missing or invalid stale file must not roll back the database change. */ }
}

export async function optimizeImage(file: File, maxDimension = 1200) {
  if (!acceptedTypes.has(file.type)) {
    throw new AppError("Formato no permitido. Usa JPG, PNG o WebP.", 422, "INVALID_IMAGE_TYPE");
  }
  if (!file.size || file.size > MAX_IMAGE_BYTES) {
    throw new AppError("La imagen debe pesar máximo 5 MB.", 422, "IMAGE_TOO_LARGE");
  }

  const source = Buffer.from(await file.arrayBuffer());
  return optimizeImageBuffer(source, maxDimension);
}

export async function optimizeImageBuffer(source: Buffer, maxDimension = 1200) {
  try {
    const pipeline = sharp(source, { failOn: "warning", limitInputPixels: 40_000_000 });
    const metadata = await pipeline.metadata();
    if (!metadata.format || !acceptedFormats.has(metadata.format) || !metadata.width || !metadata.height) {
      throw new Error("unsupported image");
    }
    return await pipeline
      .autoOrient()
      .resize({ width: maxDimension, height: maxDimension, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82, effort: 4 })
      .toBuffer();
  } catch {
    throw new AppError("La imagen está dañada o no se puede procesar.", 422, "CORRUPT_IMAGE");
  }
}

export async function storeImage(businessId: string, scope: "products" | "business" | "combos" | "landing", image: Buffer) {
  const relativePath = path.join("businesses", safeSegment(businessId), scope, `${randomUUID()}.webp`);
  const absolutePath = resolveMediaPath(relativePath);
  await mkdir(path.dirname(absolutePath), { recursive: true });
  await writeFile(absolutePath, image, { flag: "wx" });
  return relativePath;
}

export async function storePendingImage(businessId: string, file: File) {
  if (!acceptedTypes.has(file.type)) throw new AppError("Formato no permitido. Usa JPG, PNG o WebP.", 422, "INVALID_IMAGE_TYPE");
  if (!file.size || file.size > MAX_IMAGE_BYTES) throw new AppError("La imagen debe pesar máximo 5 MB.", 422, "IMAGE_TOO_LARGE");
  const relativePath = path.join("businesses", safeSegment(businessId), "queue", `${randomUUID()}.upload`);
  const absolutePath = resolveMediaPath(relativePath);
  await mkdir(path.dirname(absolutePath), { recursive: true });
  await writeFile(absolutePath, Buffer.from(await file.arrayBuffer()), { flag: "wx" });
  return relativePath;
}

export async function storeReport(businessId: string, report: Buffer) {
  const relativePath = path.join("businesses", safeSegment(businessId), "reports", `${randomUUID()}.pdf`);
  const absolutePath = resolveMediaPath(relativePath);
  await mkdir(path.dirname(absolutePath), { recursive: true });
  await writeFile(absolutePath, report, { flag: "wx" });
  return relativePath;
}
