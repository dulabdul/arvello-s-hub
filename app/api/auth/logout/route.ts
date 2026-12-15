import { NextResponse } from "next/server";
import { cookieOptions, sessionCookie } from "@/lib/auth";

export async function POST(request: Request) {
  const response = NextResponse.json({ success: true, message: "Logout berhasil" });
  response.cookies.set(sessionCookie, "", { ...cookieOptions(request), maxAge: 0 });
  return response;
}
