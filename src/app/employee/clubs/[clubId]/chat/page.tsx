import { Suspense } from "react";
import { ClubChatWorkspace } from "@/components/chat/ClubChatWorkspace";

export default async function EmployeeClubChatPage({
  params,
}: {
  params: Promise<{ clubId: string }>;
}) {
  const { clubId } = await params;

  return (
    <Suspense fallback={null}>
      <ClubChatWorkspace
        clubId={clubId}
        backHref={`/employee/clubs/${clubId}`}
        heightClassName="h-dvh md:h-[calc(100dvh-3.5rem)]"
      />
    </Suspense>
  );
}
