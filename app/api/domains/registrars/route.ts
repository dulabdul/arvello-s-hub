import { requireSession } from "@/lib/auth";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";

import { DEFAULT_REGISTRARS, RegistrarItem } from "@/lib/constants/registrars";

export async function GET(request: Request) {
  const denied = await requireSession(request);
  if (denied) return denied;
  try {
    const setting = await prisma.setting.findUnique({
      where: { key: "DOMAIN_REGISTRARS" },
    });

    const registrars: RegistrarItem[] = setting
      ? JSON.parse(setting.value)
      : DEFAULT_REGISTRARS;

    return NextResponse.json({ registrars });
  } catch (error) {
    console.error("Error fetching registrars:", error);
    return NextResponse.json({ registrars: DEFAULT_REGISTRARS });
  }
}

export async function POST(request: Request) {
  const denied = await requireSession(request);
  if (denied) return denied;
  try {
    const { registrars } = await request.json();
    if (!Array.isArray(registrars)) {
      return NextResponse.json({ error: "Format daftar registrar tidak valid" }, { status: 400 });
    }

    await prisma.setting.upsert({
      where: { key: "DOMAIN_REGISTRARS" },
      update: { value: JSON.stringify(registrars) },
      create: { key: "DOMAIN_REGISTRARS", value: JSON.stringify(registrars) },
    });

    return NextResponse.json({ success: true, registrars });
  } catch (error) {
    console.error("Error saving registrars:", error);
    return NextResponse.json({ error: "Gagal menyimpan konfigurasi registrar" }, { status: 500 });
  }
}
