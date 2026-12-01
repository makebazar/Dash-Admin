import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { verifySessionValue } from "@/lib/session";
import { sendPushToUsers } from "@/lib/push-sender";

export async function POST() {
  const signedCookie = (await cookies()).get("session_user_id")?.value;
  const userId = signedCookie ? verifySessionValue(signedCookie) : null;
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const result = await sendPushToUsers([userId], {
    title: "DashAdmin · Тест пушей",
    body: "Push-уведомления подключены и работают!",
    url: "/dashboard",
    tag: "dashadmin-test",
  });

  return NextResponse.json(result);
}
