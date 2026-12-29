import { NextResponse } from "next/server";
import { requireClubApiAccess } from "@/lib/club-api-access";
import { dashChatFetch } from "@/lib/dashchat";
import { provisionVpsProxy } from "@/lib/vps-proxy-provisioner";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> }
) {
  try {
    const { clubId } = await params;
    await requireClubApiAccess(clubId);

    const body = await request.json().catch(() => ({}));
    const result = await provisionVpsProxy({
      host: body?.host,
      sshPort: body?.sshPort,
      username: body?.username,
      password: body?.password,
      allowedIp: body?.allowedIp,
      includeHttp: Boolean(body?.includeHttp),
    });

    // Register & probe newly created proxy(ies) in DashChat proxy pool
    const urls = [result.socks5Url, ...(result.httpUrl ? [result.httpUrl] : [])].join("\n");
    let poolProxies: any[] = [];
    let registerWarning: string | null = null;

    try {
      const saved = await dashChatFetch(clubId, "/api/proxies", {
        method: "POST",
        body: {
          urls,
          label: `VPS ${String(body?.host || "").trim()}`,
        },
        timeoutMs: 45_000,
      });
      poolProxies = Array.isArray(saved) ? saved : [];
    } catch (err: any) {
      registerWarning =
        err?.message ||
        "Прокси развёрнут на VPS, но не удалось автоматически добавить его в пул DashChat";
    }

    return NextResponse.json(
      {
        ok: true,
        socks5Url: result.socks5Url,
        httpUrl: result.httpUrl,
        socks5Port: result.socks5Port,
        httpPort: result.httpPort,
        osInfo: result.osInfo,
        bbrEnabled: result.bbrEnabled,
        proxies: poolProxies,
        registerWarning,
      },
      { status: 201 }
    );
  } catch (error: any) {
    const code = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Не удалось развернуть прокси на VPS" },
      { status: code }
    );
  }
}
