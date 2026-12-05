import { NextRequest, NextResponse } from "next/server";
import { query } from "@/db";
import { ensureReleasesTable } from "@/lib/releases";

export const dynamic = "force-dynamic";

// Public: redirects to the active "DashAdmin экран" player build (managed in /dashadmin-x/screen).
export async function GET(req: NextRequest) {
  try {
    await ensureReleasesTable();

    const res = await query(
      `SELECT version, download_url, original_filename, file_size_bytes
       FROM app_releases
       WHERE app_name = 'dashadmin-screen' AND is_active = true
       ORDER BY created_at DESC
       LIMIT 1`
    );

    if (res.rowCount === 0) {
      return new NextResponse("Релиз DashAdmin экран пока не опубликован.", {
        status: 404,
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      });
    }

    const release = res.rows[0];

    if (req.nextUrl.searchParams.get("json") === "true") {
      return NextResponse.json({
        url: release.download_url,
        version: release.version,
        filename: release.original_filename,
        size: release.file_size_bytes,
      });
    }

    return NextResponse.redirect(release.download_url, {
      status: 302,
      headers: { "Cache-Control": "no-store, no-cache, must-revalidate" },
    });
  } catch (err) {
    console.error("Signage download route error:", err);
    return new NextResponse("Ошибка при получении ссылки на скачивание.", {
      status: 500,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
}
