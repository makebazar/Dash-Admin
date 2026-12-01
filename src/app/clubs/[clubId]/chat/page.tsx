import { Suspense } from "react";
import { ClubChatWorkspace } from "@/components/chat/ClubChatWorkspace";

export default async function ClubChatPage({
  params,
}: {
  params: Promise<{ clubId: string }>;
}) {
  const { clubId } = await params;

  return (
    <Suspense fallback={null}>
      <ClubChatWorkspace
        clubId={clubId}
        backHref={`/clubs/${clubId}`}
        heightClassName="h-dvh md:h-screen"
      />
    </Suspense>
  );
}
