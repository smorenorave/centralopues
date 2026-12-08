import { NextRequest, NextResponse } from "next/server";
import { readSessionToken, SESSION_COOKIE } from "./src/lib/session-token";
import { PLATFORM_SESSION_COOKIE, readPlatformSessionToken } from "./src/lib/platform-session-token";

export async function middleware(request: NextRequest) {
  if (request.nextUrl.pathname.startsWith("/admin")) {
    const adminSession = await readPlatformSessionToken(request.cookies.get(PLATFORM_SESSION_COOKIE)?.value);
    const isAdminLogin = request.nextUrl.pathname === "/admin/login";
    if (!adminSession && !isAdminLogin) return NextResponse.redirect(new URL("/admin/login", request.url));
    if (adminSession && isAdminLogin) return NextResponse.redirect(new URL("/admin", request.url));
    return NextResponse.next();
  }
  const session = await readSessionToken(request.cookies.get(SESSION_COOKIE)?.value);
  const isPublicAuth = ["/login", "/registro", "/recuperar-contrasena"].includes(request.nextUrl.pathname);
  if (!session && !isPublicAuth) return NextResponse.redirect(new URL("/login", request.url));
  // Database validation happens on the server; an expired/revoked JWT must not
  // cause a redirect loop back out of the login page.
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico).*)"],
};
