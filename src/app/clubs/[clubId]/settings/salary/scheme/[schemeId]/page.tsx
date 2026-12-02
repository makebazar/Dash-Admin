import SalarySchemeForm from "@/components/salary/SalarySchemeForm"
import { PageShell } from "@/components/layout/PageShell"

export default async function SalarySchemePage({ params }: { params: Promise<{ clubId: string, schemeId: string }> }) {
    const { clubId, schemeId } = await params

    return (
        <PageShell maxWidth="6xl">
            <SalarySchemeForm clubId={clubId} schemeId={schemeId} />
        </PageShell>
    )
}
