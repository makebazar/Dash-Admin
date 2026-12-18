import { Suspense } from "react";
import { ClubUnifiedChat } from "@/components/chat/ClubUnifiedChat";

export default async function EmployeeClubChatPage({
  params,
}: {
  params: Promise<{ clubId: string }>;
}) {
  const { clubId } = await params;

  return (
    <Suspense fallback={null}>
      <ClubUnifiedChat
        clubId={clubId}
        backHref={`/employee/clubs/${clubId}`}
        heightClassName="h-dvh md:h-[calc(100dvh-3.5rem)]"
      />
    </Suspense>
  );
}
