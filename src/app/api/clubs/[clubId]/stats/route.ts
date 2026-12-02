import { NextResponse } from 'next/server';
import { query } from '@/db';
import { cookies } from 'next/headers';

export async function GET(
    request: Request,
    { params }: { params: Promise<{ clubId: string }> }
) {
    try {
        const userId = (await cookies()).get('session_user_id')?.value;
        const { clubId } = await params;

        if (!userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const accessCheck = await query(
            `SELECT 1 FROM clubs WHERE id = $1 AND owner_id = $2
             UNION
             SELECT 1 FROM club_employees WHERE club_id = $1 AND user_id = $2`,
            [clubId, userId]
        );

        if ((accessCheck.rowCount || 0) === 0) {
            return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }

        const { getReportMetricMeta, calculateShiftIncomeTotal } = await import(
            '@/app/clubs/[clubId]/_queries/shiftStats'
        );
        const { getShiftMetricValue } = await import('@/lib/shift-metrics');

        const [metricMeta, currentShiftsRes, prevShiftsRes] = await Promise.all([
            getReportMetricMeta(clubId),
            query(
                `SELECT s.cash_income, s.card_income, s.expenses, s.report_data
                 FROM shifts s
                 LEFT JOIN shift_reports sr ON s.shift_report_id = sr.id
                 WHERE COALESCE(s.club_id, sr.club_id) = $1
                   AND s.status NOT IN ('ACTIVE', 'CANCELLED')
                   AND COALESCE(s.check_out, s.check_in) >= DATE_TRUNC('month', CURRENT_DATE)`,
                [clubId]
            ),
            query(
                `SELECT s.cash_income, s.card_income, s.expenses, s.report_data
                 FROM shifts s
                 LEFT JOIN shift_reports sr ON s.shift_report_id = sr.id
                 WHERE COALESCE(s.club_id, sr.club_id) = $1
                   AND s.status NOT IN ('ACTIVE', 'CANCELLED')
                   AND COALESCE(s.check_out, s.check_in) >= DATE_TRUNC('month', CURRENT_DATE - INTERVAL '1 month')
                   AND COALESCE(s.check_out, s.check_in) < DATE_TRUNC('month', CURRENT_DATE)`,
                [clubId]
            ),
        ]);

        const summarize = (rows: any[]) =>
            rows.reduce(
                (acc, row) => {
                    acc.total_revenue += calculateShiftIncomeTotal(row, metricMeta);
                    acc.total_expenses += getShiftMetricValue(row, 'expenses');
                    return acc;
                },
                { total_revenue: 0, total_expenses: 0 }
            );

        const current = summarize(currentShiftsRes.rows);
        const previous = summarize(prevShiftsRes.rows);

        const revenueChange = previous.total_revenue > 0
            ? ((current.total_revenue - previous.total_revenue) / previous.total_revenue * 100).toFixed(1)
            : '0';

        const expensesChange = previous.total_expenses > 0
            ? ((current.total_expenses - previous.total_expenses) / previous.total_expenses * 100).toFixed(1)
            : '0';

        const profit = current.total_revenue - current.total_expenses;
        const prevProfit = previous.total_revenue - previous.total_expenses;
        const profitChange = prevProfit > 0
            ? ((profit - prevProfit) / prevProfit * 100).toFixed(1)
            : '0';

        return NextResponse.json({
            revenue: {
                total: current.total_revenue,
                change: parseFloat(revenueChange)
            },
            expenses: {
                total: current.total_expenses,
                change: parseFloat(expensesChange)
            },
            balance: {
                actual: profit
            },
            profit: {
                total: profit,
                change: parseFloat(profitChange)
            }
        });

    } catch (error) {
        console.error('Get Stats Error:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
