import { NextResponse } from 'next/server'
import { query } from '@/db'
import { cookies } from 'next/headers'
import { requireClubFullAccess } from '@/lib/club-api-access'
import { validateChecklistItemPhotoRange } from '@/lib/checklist-photos'

let maxPhotosColumnEnsured = false
async function ensureMaxPhotosColumn() {
    if (maxPhotosColumnEnsured) return
    await query(`ALTER TABLE evaluation_template_items ADD COLUMN IF NOT EXISTS max_photos INTEGER`)
    maxPhotosColumnEnsured = true
}

export async function GET(
    request: Request,
    { params }: { params: Promise<{ clubId: string, templateId: string }> }
) {
    try {
        const userId = (await cookies()).get('session_user_id')?.value
        const { clubId, templateId } = await params

        if (!userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
        }

        // Access check
        const accessCheck = await query(
            `
            SELECT 1 FROM clubs WHERE id = $1 AND owner_id = $2
            UNION
            SELECT 1 FROM club_employees WHERE club_id = $1 AND user_id = $2
            `,
            [clubId, userId]
        )

        if ((accessCheck.rowCount || 0) === 0) {
            return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
        }

        await ensureMaxPhotosColumn()

        // Get template
        const templateRes = await query(
            `SELECT * FROM evaluation_templates WHERE id = $1 AND club_id = $2`,
            [templateId, clubId]
        )

        if (templateRes.rowCount === 0) {
            return NextResponse.json({ error: 'Not Found' }, { status: 404 })
        }

        const template = templateRes.rows[0]

        // Get active items
        const itemsRes = await query(
            `SELECT id, content, description, weight, sort_order, is_photo_required, related_entity_type, min_photos, max_photos, target_zone, options 
             FROM evaluation_template_items 
             WHERE template_id = $1 AND is_active = TRUE 
             ORDER BY sort_order ASC`,
            [templateId]
        )

        return NextResponse.json({
            ...template,
            items: itemsRes.rows
        })

    } catch (error) {
        console.error('Get Template Error:', error)
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
    }
}

export async function PATCH(
    request: Request,
    { params }: { params: Promise<{ clubId: string, templateId: string }> }
) {
    let txStarted = false
    try {
        const userId = (await cookies()).get('session_user_id')?.value
        const { clubId, templateId } = await params
        const { name, description, items, type, settings } = await request.json()

        if (!userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
        }

        await requireClubFullAccess(String(clubId))

        if (items && Array.isArray(items)) {
            for (let i = 0; i < items.length; i++) {
                const check = validateChecklistItemPhotoRange(items[i])
                if (check.minError || check.maxError) {
                    return NextResponse.json(
                        { error: `Пункт ${i + 1}: ${check.minError || check.maxError}` },
                        { status: 400 }
                    )
                }
            }
        }

        await ensureMaxPhotosColumn()

        await query('BEGIN')
        txStarted = true

        // Update template fields
        await query(
            `UPDATE evaluation_templates 
             SET name = $1, description = $2, type = $3, settings = $4, updated_at = NOW()
             WHERE id = $5 AND club_id = $6`,
            [name, description, type || 'manager_audit', settings || {}, templateId, clubId]
        )

        // Handle items
        if (items && Array.isArray(items)) {
            // Get current active items to track deletions
            const currentItemsRes = await query(
                `SELECT id FROM evaluation_template_items WHERE template_id = $1 AND is_active = TRUE`,
                [templateId]
            )
            const currentIds = new Set(currentItemsRes.rows.map(r => r.id))
            const updatedIds = new Set()

            for (let i = 0; i < items.length; i++) {
                const item = items[i]
                const { minPhotos, maxPhotos } = validateChecklistItemPhotoRange(item)
                
                if (item.id) {
                    // Update existing
                    await query(
                        `UPDATE evaluation_template_items 
                         SET content = $1, description = $2, weight = $3, sort_order = $4, is_photo_required = $5, related_entity_type = $6, min_photos = $7, max_photos = $8, target_zone = $9, options = $10, is_active = TRUE
                         WHERE id = $11 AND template_id = $12`,
                        [item.content, item.description, item.weight, i, item.is_photo_required || false, item.related_entity_type || null, minPhotos, maxPhotos, item.target_zone || null, JSON.stringify(item.options || []), item.id, templateId]
                    )
                    updatedIds.add(item.id)
                } else {
                    // Insert new
                    await query(
                        `INSERT INTO evaluation_template_items (template_id, content, description, weight, sort_order, is_photo_required, related_entity_type, min_photos, max_photos, target_zone, options, is_active)
                         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, TRUE)`,
                        [templateId, item.content, item.description, item.weight, i, item.is_photo_required || false, item.related_entity_type || null, minPhotos, maxPhotos, item.target_zone || null, JSON.stringify(item.options || [])]
                    )
                }
            }

            // Soft delete missing items
            for (const id of currentIds) {
                if (!updatedIds.has(id)) {
                    await query(
                        `UPDATE evaluation_template_items SET is_active = FALSE WHERE id = $1`,
                        [id]
                    )
                }
            }
        }

        await query('COMMIT')

        return NextResponse.json({ success: true })

    } catch (error: any) {
        if (txStarted) await query('ROLLBACK')
        console.error('Update Template Error:', error)
        const status = typeof error?.status === 'number' ? error.status : 500
        return NextResponse.json({ error: error?.message || 'Internal Server Error' }, { status })
    }
}

export async function DELETE(
    request: Request,
    { params }: { params: Promise<{ clubId: string, templateId: string }> }
) {
    try {
        const userId = (await cookies()).get('session_user_id')?.value
        const { clubId, templateId } = await params

        if (!userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
        }

        await requireClubFullAccess(String(clubId))

        // Delete template (cascade will handle items)
        await query(
            `DELETE FROM evaluation_templates WHERE id = $1 AND club_id = $2`,
            [templateId, clubId]
        )

        return NextResponse.json({ success: true })
    } catch (error: any) {
        console.error('Delete Template Error:', error)
        const status = typeof error?.status === 'number' ? error.status : 500
        return NextResponse.json({ error: error?.message || 'Internal Server Error' }, { status })
    }
}
