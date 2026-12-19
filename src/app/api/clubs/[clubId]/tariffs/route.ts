import { NextResponse } from "next/server";
import { getSmartShellClientForClub } from "@/lib/smartshell/shift-sync";
import { query } from "@/db";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> }
) {
  try {
    const { clubId } = await params;
    const clubIdInt = parseInt(clubId, 10);
    if (isNaN(clubIdInt)) {
      return NextResponse.json({ error: "Invalid club ID" }, { status: 400 });
    }

    const tariffs: Array<{ id: string | number; name: string; duration?: number; source?: string }> = [];
    let zones: Array<{ id: string | number; title: string; source?: string }> = [];

    const clubRes = await query(
      `SELECT promo_settings, inventory_settings FROM clubs WHERE id = $1`,
      [clubIdInt]
    );
    const promoSettings = clubRes.rows[0]?.promo_settings || {};
    const invSettings = clubRes.rows[0]?.inventory_settings || {};

    // 1. Fetch from SmartShell (ONLY when SmartShell integration is enabled)
    if (invSettings?.smartshell_integration_enabled === true) {
      const ssClient = await getSmartShellClientForClub(clubIdInt);
      if (ssClient) {
        const [ssTariffs, ssHostGroups] = await Promise.all([
          ssClient.getTariffs(),
          ssClient.getHostGroups(),
        ]);

        for (const t of ssTariffs) {
          if (t.is_active !== false) {
            tariffs.push({
              id: String(t.id),
              name: t.title,
              duration: t.duration,
              source: "smartshell",
            });
          }
        }

        zones = ssHostGroups.map((g) => ({
          id: String(g.id),
          title: g.title,
          source: "smartshell",
        }));
      }
    }

    // 1.5 Fetch from LANGAME MCP cached price matrix (if enabled)
    try {
      const { getClubLangameSettings } = await import("@/lib/marketing-db");
      const { getCachedPriceMatrixForClub, fetchPriceMatrixFromLangame } = await import("@/lib/langame-mcp");
      const lgSettings = await getClubLangameSettings(clubIdInt);
      if (lgSettings.enabled && lgSettings.mcpUrl && lgSettings.bearerToken) {
        let { matrix } = await getCachedPriceMatrixForClub(clubIdInt);
        if (!matrix) {
          const fetched = await fetchPriceMatrixFromLangame(clubIdInt, true).catch(() => null);
          matrix = fetched?.matrix || null;
        }
        if (matrix) {
          for (const z of matrix.zones) {
            const zId = `langame:${z.id}`;
            if (!zones.some((existing) => String(existing.id) === zId || existing.title.toLowerCase() === z.name.toLowerCase())) {
              zones.push({ id: zId, title: z.name, source: "langame" });
            }
            for (const t of z.tariffs) {
              const tId = `langame:${t.id}`;
              if (!tariffs.some((existing) => String(existing.id) === tId)) {
                tariffs.push({
                  id: tId,
                  name: t.name,
                  duration: t.durationMinutes,
                  source: "langame",
                });
              }
            }
          }
        }
      }
    } catch (lgErr) {
      console.warn("[GET /api/clubs/[clubId]/tariffs] LANGAME load skipped:", lgErr);
    }

    // 2. Fetch custom service_rules from promo_settings
    if (Array.isArray(promoSettings.service_rules)) {
      for (const r of promoSettings.service_rules) {
        if (r.id && r.name && !tariffs.some(t => String(t.id) === String(r.id))) {
          tariffs.push({
            id: String(r.id),
            name: r.name,
            source: "custom",
          });
        }
      }
    }

    // 3. Fetch custom zones from promo_settings
    if (Array.isArray(promoSettings.zones)) {
      for (const z of promoSettings.zones) {
        if (z.id && z.title && !zones.some(existing => String(existing.id) === String(z.id))) {
          zones.push({
            id: String(z.id),
            title: z.title,
            source: "custom",
          });
        }
      }
    }

    return NextResponse.json({ tariffs, zones });
  } catch (err: any) {
    console.error("[GET /api/clubs/[clubId]/tariffs error]:", err);
    return NextResponse.json({ error: "Failed to fetch tariffs" }, { status: 500 });
  }
}
