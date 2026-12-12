"use client";

import { useEffect, useRef, useState } from "react";
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from "pdfjs-dist";

type PdfState = { signatureId: string; pdf: PDFDocumentProxy | null; loading: boolean; error: string };
type Props = { signatureId: string; documentName: string; signatureLevel: string };

const errorMessage = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback;

export function SignedPdfPreview({ signatureId, documentName, signatureLevel }: Props) {
  const [source, setSource] = useState<PdfState>({ signatureId, pdf: null, loading: true, error: "" });
  const [attempt, setAttempt] = useState(0);
  const [pageNumber, setPageNumber] = useState(1);
  const [width, setWidth] = useState(0);
  const [rendering, setRendering] = useState(false);
  const [renderError, setRenderError] = useState("");
  const container = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const settledRender = useRef<Promise<void>>(Promise.resolve());
  const pdf = source.signatureId === signatureId ? source.pdf : null;
  const loading = source.signatureId !== signatureId || source.loading;
  const error = source.signatureId === signatureId ? source.error || (!loading ? renderError : "") : "";
  const isAcknowledgement = signatureLevel === "ACKNOWLEDGEMENT";

  useEffect(() => {
    const controller = new AbortController();
    let disposed = false;
    let task: PDFDocumentLoadingTask | null = null;
    let timedOut = false;
    const timeout = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
      if (task) void task.destroy().catch(() => {});
    }, 30_000);
    setSource({ signatureId, pdf: null, loading: true, error: "" });
    setPageNumber(1);
    setRenderError("");

    async function load() {
      try {
        const response = await fetch(`/api/clinical?signatureId=${encodeURIComponent(signatureId)}`, {
          cache: "no-store", credentials: "same-origin", signal: controller.signal,
          headers: { Accept: "application/pdf" },
        });
        if (!response.ok) {
          const body = await response.json().catch(() => null);
          throw new Error(typeof body?.error === "string" ? body.error : "No se pudo abrir el documento firmado.");
        }
        if (response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/pdf") {
          throw new Error("La respuesta no contiene un PDF. Vuelve a iniciar sesión e inténtalo de nuevo.");
        }
        const bytes = new Uint8Array(await response.arrayBuffer());
        if (!bytes.length || bytes.length > 15_000_000) throw new Error("El documento no se puede mostrar en el visor.");
        if (disposed) return;

        // Load PDF.js only in the browser. Render graphics without PDF scripting or annotation layers.
        // The minified build avoids PDF.js/Next's Webpack export-name collision in development.
        const pdfjs = await import("pdfjs-dist/build/pdf.min.mjs");
        if (disposed) return;
        if (controller.signal.aborted) throw new Error("La carga del documento se interrumpió.");
        pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
        task = pdfjs.getDocument({
          data: bytes, isEvalSupported: false, enableXfa: false, useWorkerFetch: false,
          useSystemFonts: true, canvasMaxAreaInBytes: 16 * 1024 * 1024,
        });
        const document = await task.promise;
        if (disposed) return;
        setSource({ signatureId, pdf: document, loading: false, error: "" });
      } catch (failure) {
        if (!disposed) setSource({ signatureId, pdf: null, loading: false, error: timedOut
          ? "El documento tardó demasiado en cargar. Comprueba tu conexión y vuelve a intentarlo."
          : errorMessage(failure, "No se pudo abrir el documento firmado.") });
      } finally {
        window.clearTimeout(timeout);
      }
    }
    void load();
    return () => {
      disposed = true;
      controller.abort();
      window.clearTimeout(timeout);
      // Destroying the loading task also destroys its document, transport and worker.
      if (task) void task.destroy().catch(() => {});
    };
  }, [signatureId, attempt]);

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const update = () => setWidth(Math.floor(element.getBoundingClientRect().width));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const target = canvas.current;
    if (!pdf || !target || width <= 0) return;
    let disposed = false;
    let task: RenderTask | null = null;
    const previous = settledRender.current;
    setRendering(true);
    setRenderError("");

    const render = async () => {
      try {
        // A cancelled render must settle before another page can use the same canvas.
        await previous;
        if (disposed) return;
        const page = await pdf.getPage(pageNumber);
        if (disposed) return;
        const original = page.getViewport({ scale: 1 });
        if (!Number.isFinite(original.width) || !Number.isFinite(original.height) || original.width <= 0 || original.height <= 0) {
          throw new Error("Esta página no tiene un tamaño válido.");
        }
        const scale = Math.min(Math.min(width, 960) / original.width, 2000 / original.height, 2);
        const viewport = page.getViewport({ scale });
        const density = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(4_000_000 / (viewport.width * viewport.height)));
        target.width = Math.ceil(viewport.width * density);
        target.height = Math.ceil(viewport.height * density);
        target.style.width = `${viewport.width}px`;
        target.style.height = `${viewport.height}px`;
        task = page.render({
          canvas: target, viewport, annotationMode: 0,
          transform: density === 1 ? undefined : [density, 0, 0, density, 0, 0],
          background: "white",
        });
        await task.promise;
        if (!disposed) setRendering(false);
      } catch (failure) {
        if (!disposed) {
          setRenderError(errorMessage(failure, "No se pudo mostrar esta página."));
          setRendering(false);
        }
      }
    };
    settledRender.current = render();
    return () => { disposed = true; task?.cancel(); };
  }, [pdf, pageNumber, width]);

  const unavailable = loading || !pdf || rendering || !!error;
  return <section aria-label={`Vista de ${documentName}`} aria-busy={loading || rendering}>
    <div className="form-actions" style={{ flexWrap: "wrap", marginBottom: 12 }}>
      <button type="button" className="button secondary" disabled={unavailable || pageNumber <= 1} onClick={() => setPageNumber(page => page - 1)}>Anterior</button>
      <span role="status">{pdf ? `Página ${pageNumber} de ${pdf.numPages}` : error ? "Documento no disponible" : "Cargando documento…"}</span>
      <button type="button" className="button secondary" disabled={unavailable || pageNumber >= (pdf?.numPages ?? 1)} onClick={() => setPageNumber(page => page + 1)}>Siguiente</button>
      <button type="button" className="button primary" disabled={unavailable || pageNumber === pdf?.numPages} onClick={() => pdf && setPageNumber(pdf.numPages)}>{isAcknowledgement ? "Ver confirmación" : "Ver firma"} · última página</button>
    </div>
    <p>{isAcknowledgement ? "La confirmación de lectura y sus evidencias están en la última página." : "La firma del paciente y sus evidencias están en la última página."}</p>
    {error && <div className="alert danger" role="alert"><p>{error}</p><button type="button" className="button secondary" onClick={() => setAttempt(value => value + 1)}>Reintentar</button></div>}
    <div ref={container} style={{ width: "100%", minWidth: 0, minHeight: error ? undefined : 220, overflow: "auto", background: "#f0f2f1", borderRadius: 8 }}>
      {!error && (loading || rendering) && <p role="status" style={{ padding: 16 }}>{loading ? "Cargando documento firmado…" : "Mostrando página…"}</p>}
      <canvas ref={canvas} hidden={loading || rendering || !!error || !pdf} role="img" aria-label={`${documentName}, página ${pageNumber}${pdf ? ` de ${pdf.numPages}` : ""}`} style={{ display: loading || rendering || error || !pdf ? "none" : "block", margin: "0 auto", maxWidth: "100%", background: "white" }} />
    </div>
  </section>;
}
