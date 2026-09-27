import assert from "node:assert/strict";
import { File } from "node:buffer";
import test from "node:test";
import sharp from "sharp";
import { MAX_IMAGE_BYTES, optimizeImage, readTenantMedia, removeTenantMedia, storeImage } from "../src/lib/media";

test("optimiza una imagen válida y rechaza contenido corrupto", async () => {
  const png = await sharp({ create: { width: 1800, height: 900, channels: 3, background: "#126b5a" } }).png().toBuffer();
  const optimized = await optimizeImage(new File([png], "producto.png", { type: "image/png" }) as unknown as globalThis.File);
  const metadata = await sharp(optimized).metadata();
  assert.equal(metadata.format, "webp");
  assert.equal(metadata.width, 1200);
  assert.equal(metadata.height, 600);

  await assert.rejects(
    optimizeImage(new File([Buffer.from("no es una imagen")], "rota.png", { type: "image/png" }) as unknown as globalThis.File),
    (error: unknown) => typeof error === "object" && error !== null && "code" in error && error.code === "CORRUPT_IMAGE",
  );
  await assert.rejects(
    optimizeImage(new File([png], "producto.gif", { type: "image/gif" }) as unknown as globalThis.File),
    (error: unknown) => typeof error === "object" && error !== null && "code" in error && error.code === "INVALID_IMAGE_TYPE",
  );
  await assert.rejects(
    optimizeImage(new File([Buffer.alloc(MAX_IMAGE_BYTES + 1)], "pesada.png", { type: "image/png" }) as unknown as globalThis.File),
    (error: unknown) => typeof error === "object" && error !== null && "code" in error && error.code === "IMAGE_TOO_LARGE",
  );
});

test("el almacenamiento de imágenes impide leer rutas de otro negocio", async () => {
  const businessA = `test-a-${crypto.randomUUID()}`;
  const businessB = `test-b-${crypto.randomUUID()}`;
  const path = await storeImage(businessA, "products", Buffer.from("imagen aislada"));
  try {
    assert.equal((await readTenantMedia(businessA, path)).toString(), "imagen aislada");
    await assert.rejects(readTenantMedia(businessB, path), (error: unknown) => typeof error === "object" && error !== null && "code" in error && error.code === "FORBIDDEN_IMAGE");
  } finally {
    await removeTenantMedia(businessA, path);
  }
});
