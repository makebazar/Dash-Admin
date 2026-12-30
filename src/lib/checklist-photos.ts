export interface ChecklistPhotoRule {
    is_photo_required?: boolean | null
    min_photos?: number | string | null
    max_photos?: number | string | null
}

export interface PhotoRangeValidationResult {
    minError?: string
    maxError?: string
    minPhotos: number
    maxPhotos: number | null
}

export function parseOptionalPhotoCount(value: unknown): number | null | 'invalid' {
    if (value === '' || value === null || value === undefined) return null
    if (typeof value === 'number') {
        return Number.isInteger(value) && value >= 1 ? value : 'invalid'
    }
    if (typeof value === 'string') {
        const trimmed = value.trim()
        if (trimmed === '') return null
        if (!/^\d+$/.test(trimmed)) return 'invalid'
        const parsed = Number.parseInt(trimmed, 10)
        return Number.isInteger(parsed) && parsed >= 1 ? parsed : 'invalid'
    }
    return 'invalid'
}

export function validateChecklistItemPhotoRange(item: ChecklistPhotoRule): PhotoRangeValidationResult {
    if (!item.is_photo_required) {
        return { minPhotos: 0, maxPhotos: null }
    }

    const parsedMin = parseOptionalPhotoCount(item.min_photos)
    const parsedMax = parseOptionalPhotoCount(item.max_photos)

    let minError: string | undefined
    let maxError: string | undefined

    if (parsedMin === null) {
        minError = 'Укажите мин. кол-во фото'
    } else if (parsedMin === 'invalid') {
        minError = 'Число должно быть ≥ 1'
    }

    if (parsedMax === 'invalid') {
        maxError = 'Число должно быть ≥ 1'
    } else if (typeof parsedMin === 'number' && typeof parsedMax === 'number' && parsedMax < parsedMin) {
        maxError = 'Не меньше мин.'
    }

    return {
        minError,
        maxError,
        minPhotos: typeof parsedMin === 'number' ? parsedMin : 0,
        maxPhotos: typeof parsedMax === 'number' ? parsedMax : null,
    }
}

export function isPhotoCountSatisfied(
    uploadedCount: number,
    item: ChecklistPhotoRule
): { ok: boolean; reason?: 'too_few' | 'too_many'; minRequired: number; maxAllowed: number | null } {
    if (!item.is_photo_required) {
        return { ok: true, minRequired: 0, maxAllowed: null }
    }

    const parsedMin = parseOptionalPhotoCount(item.min_photos)
    const minRequired = typeof parsedMin === 'number' ? parsedMin : 1

    const parsedMax = parseOptionalPhotoCount(item.max_photos)
    const maxAllowed = typeof parsedMax === 'number' && parsedMax >= minRequired ? parsedMax : null

    if (uploadedCount < minRequired) {
        return { ok: false, reason: 'too_few', minRequired, maxAllowed }
    }
    if (maxAllowed !== null && uploadedCount > maxAllowed) {
        return { ok: false, reason: 'too_many', minRequired, maxAllowed }
    }
    return { ok: true, minRequired, maxAllowed }
}

export function formatPhotoRequirementLabel(item: ChecklistPhotoRule, uploadedCount?: number): string {
    if (!item.is_photo_required) return 'Добавить фото'

    const parsedMin = parseOptionalPhotoCount(item.min_photos)
    const minRequired = typeof parsedMin === 'number' ? parsedMin : 1
    const parsedMax = parseOptionalPhotoCount(item.max_photos)
    const maxAllowed = typeof parsedMax === 'number' && parsedMax >= minRequired ? parsedMax : null

    const progress = typeof uploadedCount === 'number' && uploadedCount > 0 ? `, загружено: ${uploadedCount}` : ''

    if (maxAllowed !== null && maxAllowed > minRequired) {
        return `Добавить фото (от ${minRequired} до ${maxAllowed}${progress})`
    }
    if (maxAllowed !== null && maxAllowed === minRequired) {
        return `Добавить фото (${minRequired} шт.${progress})`
    }
    return `Добавить фото (минимум ${minRequired}${progress})`
}
