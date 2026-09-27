import { centralo, UpstreamError } from "../../../../../lib/centralo";
const headers = { "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff" };
type Context = { params: Promise<{ slug: string; path?: string[] }> };
async function proxy(request: Request, context: Context) {
  try {
    const { slug, path = [] } = await context.params;
    const part = path.join("/");
    if (!((request.method === "GET" && (part === "" || part === "media")) || (request.method === "POST" && part === "order"))) return Response.json({ error: "Ruta no disponible." }, { status: 404, headers });
    if (request.method === "POST" && Number(request.headers.get("content-length")) > 4096) return Response.json({ error: "Solicitud demasiado grande." }, { status: 413, headers });
    const body = request.method === "POST" ? await request.text() : undefined;
    if (body && body.length > 4096) return Response.json({ error: "Solicitud demasiado grande." }, { status: 413, headers });
    const suffix = (part ? "/" + part : "") + (part === "media" ? new URL(request.url).search : "");
    const upstream = await centralo(slug, suffix, { method: request.method, ...(body ? { body, headers: { "Content-Type": "application/json" } } : {}) });
    return new Response(upstream.body, { status: upstream.status, headers: { ...headers, "Content-Type": upstream.headers.get("content-type") ?? "application/json" } });
  } catch (error) { return Response.json({ error: "La tienda no está disponible en este momento. Intenta nuevamente." }, { status: error instanceof UpstreamError ? error.status : 503, headers }); }
}
export const GET = proxy;
export const POST = proxy;
export const dynamic = "force-dynamic";

