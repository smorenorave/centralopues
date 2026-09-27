export async function fetchJson<T>(url: string, init?: RequestInit, timeoutMs = 30_000): Promise<T> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), timeoutMs);
  const abortFromCaller = () => controller.abort();
  init?.signal?.addEventListener("abort", abortFromCaller, { once: true });
  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error ?? "No pudimos completar la operación.");
    return data as T;
  } catch (error) {
    if (controller.signal.aborted && !init?.signal?.aborted) throw new Error("La operación tardó demasiado. Verifica tu conexión e inténtalo nuevamente.");
    throw error;
  } finally {
    window.clearTimeout(timeout);
    init?.signal?.removeEventListener("abort", abortFromCaller);
  }
}

export const jsonRequest = (method: string, body?: unknown): RequestInit => ({ method, headers: { "content-type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });

export type AsyncJob = {
  id: string;
  status: "PENDING" | "RUNNING" | "RETRY" | "COMPLETED" | "FAILED" | "CANCELLED";
  result: Record<string, unknown> | null;
  downloadUrl: string | null;
  filename: string | null;
  error: string | null;
};

export async function waitForJob(jobId: string, timeoutMs = 25_000): Promise<AsyncJob> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const job = await fetchJson<AsyncJob>(`/api/jobs/${encodeURIComponent(jobId)}`, undefined, 10_000);
    if (job.status === "COMPLETED") return job;
    if (job.status === "FAILED" || job.status === "CANCELLED") {
      throw new Error(job.error ?? "La tarea no pudo completarse.");
    }
    await new Promise((resolve) => window.setTimeout(resolve, 500));
  }
  throw new Error("La imagen continúa procesándose. El registro quedó guardado; recarga en unos segundos para comprobarla.");
}
