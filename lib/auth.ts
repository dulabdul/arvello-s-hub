import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { readAuthConfig } from "@/lib/config/server";

export const sessionCookie = "fh_session";

export function cookieOptions(request: Request) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production" || new URL(request.url).protocol === "https:",
    path: "/",
  };
}

export async function encrypt(payload: { user: { email: string } }) {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(new TextEncoder().encode(readAuthConfig().secret));
}

export async function decrypt(input: string) {
  try {
    const { email, secret } = readAuthConfig();
    const { payload } = await jwtVerify(input, new TextEncoder().encode(secret), {
      algorithms: ["HS256"],
      requiredClaims: ["exp", "iat"],
      maxTokenAge: "7d",
    });
    const user = payload.user;
    return user && typeof user === "object" && "email" in user && user.email === email
      ? payload : null;
  } catch {
    return null;
  }
}

export function unauthorized() {
  return NextResponse.json({ error: "Silakan masuk kembali" }, { status: 401 });
}

export async function requireSession(request?: Request) {
  const jar = request
    ? new NextRequest(request.url, { headers: request.headers }).cookies
    : await cookies();
  const token = jar.get(sessionCookie)?.value;
  if (!token || !(await decrypt(token))) return unauthorized();
}
