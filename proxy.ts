import { NextRequest, NextResponse } from "next/server";
import { decrypt, sessionCookie, unauthorized } from "@/lib/auth";
import { rateLimit } from "@/lib/services/rateLimit";

const assets = new Set([
  "/favicon.ico", "/sw.js", "/manifest.webmanifest", "/manifest.json",
  "/apple-touch-icon.png", "/logo.png",
]);

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (assets.has(path) || /^\/(icons|splash)\/[^/]+\.(png|ico|svg)$/.test(path) ||
      ["/api/cron/deliveries", "/api/cron/reminders"].includes(path)) {
    return NextResponse.next();
  }

  const login = path === "/api/auth/login";
  const proposalApi = /^\/api\/public\/proposal\/[^/]+$/.test(path);
  if (login || proposalApi || path === "/portfolio" || /^\/proposal\/[^/]+$/.test(path)) {
    const action = login ? "login" : proposalApi && request.method === "POST" ? "decision" : "read";
    try {
      return await rateLimit(request, action) ?? NextResponse.next();
    } catch {
      return NextResponse.json({ error: "Layanan belum tersedia" }, { status: 503 });
    }
  }

  const token = request.cookies.get(sessionCookie)?.value;
  const session = token && await decrypt(token);
  if (path === "/login") {
    return session ? NextResponse.redirect(new URL("/", request.url)) : NextResponse.next();
  }
  if (session) return NextResponse.next();
  if (path.startsWith("/api/")) return unauthorized();
  const loginUrl = new URL("/login", request.url);
  if (path !== "/") loginUrl.searchParams.set("next", path + request.nextUrl.search);
  return NextResponse.redirect(loginUrl);
}

export const config = { matcher: "/((?!_next/static/|_next/image$).*)" };
