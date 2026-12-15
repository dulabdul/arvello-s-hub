import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { exportEntityData, ExportFormat, isExportEntity } from "@/lib/services/export/serialize";

export async function GET(
  request: Request,
  context: { params: Promise<{ entity: string }> },
) {
  const denied = await requireSession(request);
  if (denied) return denied;

  const { entity } = await context.params;
  if (!isExportEntity(entity)) {
    return NextResponse.json({ error: "Entitas ekspor tidak didukung." }, { status: 400 });
  }

  const formatParam = (new URL(request.url).searchParams.get("format") || "csv").toLowerCase();
  if (formatParam !== "csv" && formatParam !== "json") {
    return NextResponse.json({ error: "Format ekspor harus csv atau json." }, { status: 400 });
  }

  try {
    const exported = await exportEntityData(entity, formatParam as ExportFormat);
    return new Response(exported.body, {
      status: 200,
      headers: {
        "Content-Type": exported.contentType,
        "Content-Disposition": `attachment; filename="${exported.filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("Data export failed:", error instanceof Error ? error.name : "UnknownError");
    return NextResponse.json({ error: "Gagal mengekspor data." }, { status: 500 });
  }
}
