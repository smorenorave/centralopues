"use client";
export default function ErrorPage({ reset }: { reset: () => void }) { return <main className="status-page"><h1>No pudimos cargar la tienda.</h1><p>Intenta nuevamente en un momento.</p><button onClick={reset}>Volver a intentar</button></main>; }

