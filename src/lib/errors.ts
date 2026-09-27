import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { headers } from "next/headers";
import { ZodError } from "zod";
import { db } from "./db";
import { readSessionToken, SESSION_COOKIE } from "./session-token";
import { AppError } from "./app-error";

export { AppError } from "./app-error";

async function recordUnexpectedError(error: unknown) {
  try {
    const [cookieStore, headerStore] = await Promise.all([cookies(), headers()]);
    const session = await readSessionToken(cookieStore.get(SESSION_COOKIE)?.value);
    const businessId = session && await db.business.count({ where: { id: session.businessId } }) ? session.businessId : null;
    const message = error instanceof Error ? error.message.slice(0, 500) : "Error no identificado";
    const endpoint = headerStore.get("x-next-url") ?? headerStore.get("next-url") ?? headerStore.get("x-invoke-path") ?? null;
    await db.systemEvent.create({ data: { businessId, level: "ERROR", source: endpoint ? `API:${endpoint}`.slice(0, 191) : "API", code: error instanceof Error ? error.name.slice(0, 80) : null, message, detailsJson: JSON.stringify({ userId: session?.userId ?? null, endpoint, host: headerStore.get("x-forwarded-host") ?? headerStore.get("host"), userAgent: headerStore.get("user-agent")?.slice(0, 300) ?? null, stack: error instanceof Error ? error.stack?.slice(0, 4000) ?? null : null, occurredAt: new Date().toISOString() }) } });
  } catch (loggingError) {
    console.error("[api] No se pudo registrar el evento", loggingError instanceof Error ? loggingError.message : "unknown");
  }
}

export async function apiError(error: unknown) {
  if (error instanceof AppError) {
    return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
  }
  if (error instanceof ZodError) {
    return NextResponse.json(
      { error: "Hay datos inválidos. Revisa el formulario.", code: "VALIDATION_ERROR", details: error.issues },
      { status: 422 },
    );
  }
  if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
    return NextResponse.json({ error: "Ya existe un registro con esos datos.", code: "DUPLICATE" }, { status: 409 });
  }
  if (typeof error === "object" && error !== null && "code" in error && error.code === "P2025") return NextResponse.json({ error: "El registro solicitado ya no existe.", code: "NOT_FOUND" }, { status: 404 });
  if (typeof error === "object" && error !== null && "code" in error && error.code === "P2003") return NextResponse.json({ error: "La operación entra en conflicto con información relacionada.", code: "RELATED_DATA_CONFLICT" }, { status: 409 });
  console.error("[api] Error no controlado", error instanceof Error ? { name: error.name, message: error.message } : "unknown");
  await recordUnexpectedError(error);
  return NextResponse.json({ error: "No pudimos completar la operación.", code: "INTERNAL_ERROR" }, { status: 500 });
}
