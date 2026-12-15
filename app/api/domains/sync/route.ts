import { requireSession } from "@/lib/auth";
import { NextResponse } from "next/server";
import { CloudflareError, syncZonesFromCloudflare } from "@/lib/services/cloudflare/api";

export async function POST(request: Request) {
  const denied = await requireSession(request);
  if (denied) return denied;
  try {
    const { syncedCount } = await syncZonesFromCloudflare();
    return NextResponse.json({
      success: true,
      message: `Sinkronisasi berhasil. ${syncedCount} domain baru ditambahkan.`,
      syncedCount,
    });
  } catch (error) {
    if (error instanceof CloudflareError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json(
      { error: "Gagal sinkronisasi domain dengan Cloudflare." },
      { status: 500 },
    );
  }
}
