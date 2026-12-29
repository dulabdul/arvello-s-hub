import { requireSession } from "@/lib/auth";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { createZone, getZone } from "@/lib/services/cloudflare/api";

export async function GET(request: Request) {
  const denied = await requireSession(request);
  if (denied) return denied;
  try {
    const domains = await prisma.domain.findMany({
      include: {
        project: { select: { id: true, name: true, client: { select: { name: true, company: true } } } },
        recurring: { select: { id: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    for (const domain of domains) {
      if (domain.status === "PENDING" && domain.zoneId) {
        try {
          const zoneInfo = await getZone(domain.zoneId);
          if (zoneInfo.status === "active") {
            domain.status = "ACTIVE";
            await prisma.domain.update({
              where: { id: domain.id },
              data: { status: "ACTIVE" }
            });
          }
        } catch (e) {
          console.error("Failed to sync zone status", e);
        }
      }
    }

    return NextResponse.json(domains);
  } catch (error) {
    console.error("Error fetching domains:", error);
    return NextResponse.json({ error: "Daftar domain gagal dimuat." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const denied = await requireSession(req);
  if (denied) return denied;
  try {
    const body = await req.json();
    const { name, registrar, projectId, expiresAt } = body;

    if (!name) {
      return NextResponse.json({ error: "Nama domain wajib diisi" }, { status: 400 });
    }

    let zoneResult;
    try {
      zoneResult = await createZone(name);
    } catch (cause) {
      return NextResponse.json({ error: cause instanceof Error ? cause.message : "Cloudflare menolak domain ini." }, { status: 400 });
    }

    const domain = await prisma.domain.create({
      data: {
        name: zoneResult.name,
        zoneId: zoneResult.id,
        registrar: registrar || null,
        projectId: projectId || null,
        expiresAt: expiresAt ? new Date(expiresAt) : null,
        status: zoneResult.status === "active" ? "ACTIVE" : "PENDING",
      }
    });

    return NextResponse.json(domain, { status: 201 });
  } catch (error) {
    console.error("Error adding domain:", error);
    return NextResponse.json({ error: "Domain gagal ditambahkan." }, { status: 500 });
  }
}
