import { PageSkeleton } from "@/components/layout/PageShell"

export default function ClubLoading() {
    return <PageSkeleton variant="list" statsCount={4} rowsCount={4} />
}
