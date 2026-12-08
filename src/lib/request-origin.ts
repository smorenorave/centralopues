import { AppError } from "./app-error";

// The reverse proxy may expose HTTPS while Next receives a localhost HTTP URL.
// Trust deployment configuration, never client-supplied forwarded headers.
export function checkOrigin(request: Request, publicOrigin = process.env.APP_ORIGIN) {
  if (["GET", "HEAD", "OPTIONS"].includes(request.method)) return;
  const origin = request.headers.get("origin");
  const expected = new URL(publicOrigin || request.url).origin;
  if (request.headers.get("sec-fetch-site") === "cross-site" || (origin && origin !== expected)) {
    throw new AppError("Origen de solicitud no autorizado.", 403, "INVALID_ORIGIN");
  }
}
