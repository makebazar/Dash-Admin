import { Suspense } from "react";
import { ClubUnifiedChat } from "@/components/chat/ClubUnifiedChat";

export default async function ClubChatPage({
  params,
}: {
  params: Promise<{ clubId: string }>;
}) {
  const { clubId } = await params;

  return (
    <Suspense fallback={null}>
      <ClubUnifiedChat
        clubId={clubId}
        backHref={`/clubs/${clubId}`}
        heightClassName="h-dvh md:h-screen"
      />
    </Suspense>
  );
}
