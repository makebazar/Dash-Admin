import { NextResponse } from 'next/server';
import { query } from '@/db';
import { cookies } from 'next/headers';
import { requireClubFullAccess } from '@/lib/club-api-access';
import { validateChecklistItemPhotoRange } from '@/lib/checklist-photos';

// Force revalidation of this route
export const dynamic = 'force-dynamic';

let maxPhotosColumnEnsured = false;
async function ensureMaxPhotosColumn() {
    if (maxPhotosColumnEnsured) return;
    await query(`ALTER TABLE evaluation_template_items ADD COLUMN IF NOT EXISTS max_photos INTEGER`);
    maxPhotosColumnEnsured = true;
}

// Helper to reset query plans
async function resetQueryPlans() {
    try {
        await query('DISCARD PLANS');
    } catch (e) {
        console.warn('Failed to discard plans:', e);
    }
}

export async function GET(
    request: Request,
    { params }: { params: Promise<{ clubId: string }> }
) {
    try {
        await resetQueryPlans();
        
        const userId = (await cookies()).get('session_user_id')?.value;
        const { clubId } = await params;

        if (!userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        // Check access
        const accessCheck = await query(
            `
            SELECT 1 FROM clubs WHERE id = $1 AND owner_id = $2
            UNION
            SELECT 1 FROM club_employees WHERE club_id = $1 AND user_id = $2
            `,
            [clubId, userId]
        );

        if ((accessCheck.rowCount || 0) === 0) {
            return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }

        await ensureMaxPhotosColumn();

        // Get templates with items
        const templatesResult = await query(
            `
            SELECT t.*, 
                   COALESCE(
                       JSON_AGG(
                           JSON_BUILD_OBJECT(
                               'id', ti.id,
                               'content', ti.content,
                               'description', ti.description,
                               'weight', ti.weight,
                               'sort_order', ti.sort_order,
                               'is_photo_required', ti.is_photo_required,
                               'min_photos', ti.min_photos,
                               'max_photos', ti.max_photos,
                               'related_entity_type', ti.related_entity_type,
                               'target_zone', ti.target_zone,
                               'options', ti.options
                           ) ORDER BY ti.sort_order
                       ) FILTER (WHERE ti.id IS NOT NULL), 
                       '[]'::json
                   ) as items
            FROM evaluation_templates t
            LEFT JOIN evaluation_template_items ti ON t.id = ti.template_id AND ti.is_active = TRUE
            WHERE t.club_id = $1
            GROUP BY t.id
            ORDER BY t.created_at DESC
            `,
            [clubId]
        );

        return NextResponse.json(templatesResult.rows);

    } catch (error) {
        console.error('Get Templates Error:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

export async function POST(
    request: Request,
    { params }: { params: Promise<{ clubId: string }> }
) {
    let txStarted = false;
    try {
        await resetQueryPlans();
        
        const userId = (await cookies()).get('session_user_id')?.value;
        const { clubId } = await params;
        const { name, description, items, type, settings } = await request.json();

        if (!userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        await requireClubFullAccess(String(clubId));

        if (items && Array.isArray(items)) {
            for (let i = 0; i < items.length; i++) {
                const check = validateChecklistItemPhotoRange(items[i]);
                if (check.minError || check.maxError) {
                    return NextResponse.json(
                        { error: `Пункт ${i + 1}: ${check.minError || check.maxError}` },
                        { status: 400 }
                    );
                }
            }
        }

        await ensureMaxPhotosColumn();

        await query('BEGIN');
        txStarted = true;

        // Insert template
        const templateResult = await query(
            `INSERT INTO evaluation_templates (club_id, name, description, type, settings)
             VALUES ($1, $2, $3, $4, $5)
             RETURNING id`,
            [clubId, name, description, type || 'manager_audit', settings || {}]
        );
        const templateId = templateResult.rows[0].id;

        // Insert items
        if (items && Array.isArray(items)) {
            for (let i = 0; i < items.length; i++) {
                const item = items[i];
                const { minPhotos, maxPhotos } = validateChecklistItemPhotoRange(item);
                await query(
                    `INSERT INTO evaluation_template_items (template_id, content, description, weight, sort_order, is_photo_required, related_entity_type, min_photos, max_photos, target_zone)
                     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
                    [templateId, item.content, item.description, item.weight || 1.0, i, item.is_photo_required || false, item.related_entity_type || null, minPhotos, maxPhotos, item.target_zone || null]
                );
            }
        }

        await query('COMMIT');

        return NextResponse.json({ success: true, id: templateId });

    } catch (error: any) {
        if (txStarted) await query('ROLLBACK');
        console.error('Create Template Error:', error);
        const status = typeof error?.status === 'number' ? error.status : 500
        return NextResponse.json({ error: error?.message || 'Internal Server Error' }, { status });
    }
}
