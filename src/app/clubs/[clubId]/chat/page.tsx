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
        heightClassName="h-[calc(100dvh-3.5rem)] md:h-screen"
      />
    </Suspense>
  );
}
