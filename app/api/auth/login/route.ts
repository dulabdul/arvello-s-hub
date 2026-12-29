import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { cookieOptions, encrypt, sessionCookie } from "@/lib/auth";
import { readAuthConfig } from "@/lib/config/server";

function digest(value: string) {
  return createHash("sha256").update(value).digest();
}

export async function POST(request: Request) {
  try {
    const admin = readAuthConfig();
    const body = await request.json().catch(() => null);
    if (typeof body?.password !== "string" ||
        !timingSafeEqual(digest(body.password), digest(admin.password)) ||
        body.email !== admin.email) {
      return NextResponse.json(
        { success: false, error: "Email atau kata sandi salah" },
        { status: 401 },
      );
    }
    const session = await encrypt({ user: { email: admin.email } });
    const response = NextResponse.json({ success: true, message: "Login berhasil" });
    response.cookies.set(sessionCookie, session, {
      ...cookieOptions(request),
      maxAge: 7 * 24 * 60 * 60,
    });
    return response;
  } catch {
    return NextResponse.json({ success: false, error: "Login belum tersedia" }, { status: 503 });
  }
}
