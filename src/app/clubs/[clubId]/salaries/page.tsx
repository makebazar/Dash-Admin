'use client';

import { useEffect, useState } from 'react';
import PayrollDashboard from '@/components/payroll/PayrollDashboard';
import { PageShell, PageSkeleton } from '@/components/layout/PageShell';

export default function SalariesPage({ params }: { params: Promise<{ clubId: string }> }) {
    const [clubId, setClubId] = useState<string>('');

    useEffect(() => {
        params.then(p => setClubId(p.clubId));
    }, [params]);

    if (!clubId) {
        return (
            <PageShell maxWidth="6xl">
                <PageSkeleton />
            </PageShell>
        );
    }

    return (
        <PageShell maxWidth="6xl">
            <PayrollDashboard clubId={clubId} />
        </PageShell>
    );
}
