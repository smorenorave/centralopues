export class UpstreamError extends Error { constructor(public status: number) { super("No pudimos cargar la tienda."); } }
export async function centralo(slug: string, suffix = "", init?: RequestInit) {
  const origin = process.env.CENTRALOPUES_API_ORIGIN;
  if (!origin) throw new Error("Configura CENTRALOPUES_API_ORIGIN.");
  const base = new URL(origin);
  if (!["http:", "https:"].includes(base.protocol) || base.username || base.password || base.pathname !== "/" || base.search || base.hash) throw new Error("CENTRALOPUES_API_ORIGIN debe ser un origen HTTP(S).");
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 63) throw new UpstreamError(404);
  return fetch(new URL("/api/public/landing/" + encodeURIComponent(slug) + suffix, base), {
    ...init, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15000),
  });
}

