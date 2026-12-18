import { redirect } from "next/navigation";

export default async function LegacyMessengerRedirectPage({
  params,
}: {
  params: Promise<{ clubId: string }>;
}) {
  const { clubId } = await params;
  redirect(`/clubs/${clubId}/marketing?tab=settings`);
}
