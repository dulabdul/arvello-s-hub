import { requireSession } from "@/lib/auth";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { getCloudflareAuth } from "@/lib/services/cloudflare/api";

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireSession(req);
  if (denied) return denied;
  try {
    const { id } = await params;
    
    const domain = await prisma.domain.findUnique({
      where: { id }
    });

    if (!domain) {
      return NextResponse.json({ error: "Domain tidak ditemukan." }, { status: 404 });
    }

    if (domain.zoneId) {
      try {
        const { token } = await getCloudflareAuth();
        const res = await fetch(`https://api.cloudflare.com/client/v4/zones/${domain.zoneId}`, {
          method: "DELETE",
          headers: {
            "Authorization": `Bearer ${token}`,
            "Content-Type": "application/json"
          }
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          console.warn("CF Delete Zone Error:", data.errors);
        }
      } catch (cfErr) {
        console.warn("Failed to delete zone from Cloudflare:", cfErr);
      }
    }

    // Always delete from local DB
    await prisma.domain.delete({
      where: { id }
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting domain:", error);
    return NextResponse.json({ error: "Domain gagal dihapus." }, { status: 500 });
  }
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireSession(req);
  if (denied) return denied;
  try {
    const { id } = await params;
    const body = await req.json();
    const { registrar, expiresAt, projectId } = body;

    const updated = await prisma.domain.update({
      where: { id },
      data: {
        registrar,
        projectId: projectId === undefined ? undefined : projectId || null,
        expiresAt: expiresAt !== undefined ? (expiresAt ? new Date(expiresAt) : null) : undefined,
      }
    });

    return NextResponse.json(updated);
  } catch (error) {
    console.error("Error updating domain:", error);
    return NextResponse.json({ error: "Domain gagal diperbarui." }, { status: 500 });
  }
}

