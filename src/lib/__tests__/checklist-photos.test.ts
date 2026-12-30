import { describe, expect, it } from 'vitest'
import {
    formatPhotoRequirementLabel,
    isPhotoCountSatisfied,
    parseOptionalPhotoCount,
    validateChecklistItemPhotoRange,
} from '../checklist-photos'

describe('checklist-photos', () => {
    it('parses optional positive integer counts', () => {
        expect(parseOptionalPhotoCount('')).toBeNull()
        expect(parseOptionalPhotoCount(null)).toBeNull()
        expect(parseOptionalPhotoCount(undefined)).toBeNull()
        expect(parseOptionalPhotoCount('4')).toBe(4)
        expect(parseOptionalPhotoCount(2)).toBe(2)
        expect(parseOptionalPhotoCount('0')).toBe('invalid')
        expect(parseOptionalPhotoCount('-1')).toBe('invalid')
        expect(parseOptionalPhotoCount('1.5')).toBe('invalid')
    })

    it('blocks empty min_photos when photo is required and validates range bounds', () => {
        expect(validateChecklistItemPhotoRange({ is_photo_required: false, min_photos: '', max_photos: '' })).toEqual({
            minPhotos: 0,
            maxPhotos: null,
        })

        const emptyMin = validateChecklistItemPhotoRange({ is_photo_required: true, min_photos: '', max_photos: '4' })
        expect(emptyMin.minError).toBeTruthy()
        expect(emptyMin.maxError).toBeUndefined()

        const reversedRange = validateChecklistItemPhotoRange({ is_photo_required: true, min_photos: '4', max_photos: '2' })
        expect(reversedRange.minError).toBeUndefined()
        expect(reversedRange.maxError).toBeTruthy()

        expect(validateChecklistItemPhotoRange({ is_photo_required: true, min_photos: '2', max_photos: '4' })).toEqual({
            minError: undefined,
            maxError: undefined,
            minPhotos: 2,
            maxPhotos: 4,
        })

        expect(validateChecklistItemPhotoRange({ is_photo_required: true, min_photos: '3', max_photos: '' })).toEqual({
            minError: undefined,
            maxError: undefined,
            minPhotos: 3,
            maxPhotos: null,
        })
    })

    it('checks uploaded photo counts against min and max bounds', () => {
        const rangeRule = { is_photo_required: true, min_photos: 2, max_photos: 4 }
        expect(isPhotoCountSatisfied(1, rangeRule)).toMatchObject({ ok: false, reason: 'too_few', minRequired: 2, maxAllowed: 4 })
        expect(isPhotoCountSatisfied(2, rangeRule)).toMatchObject({ ok: true, minRequired: 2, maxAllowed: 4 })
        expect(isPhotoCountSatisfied(4, rangeRule)).toMatchObject({ ok: true, minRequired: 2, maxAllowed: 4 })
        expect(isPhotoCountSatisfied(5, rangeRule)).toMatchObject({ ok: false, reason: 'too_many', minRequired: 2, maxAllowed: 4 })

        const openMaxRule = { is_photo_required: true, min_photos: 2, max_photos: null }
        expect(isPhotoCountSatisfied(6, openMaxRule)).toMatchObject({ ok: true, minRequired: 2, maxAllowed: null })
    })

    it('formats photo requirement labels for ranges and open-ended minimums', () => {
        expect(formatPhotoRequirementLabel({ is_photo_required: true, min_photos: 2, max_photos: 4 }, 0)).toBe('Добавить фото (от 2 до 4)')
        expect(formatPhotoRequirementLabel({ is_photo_required: true, min_photos: 2, max_photos: 4 }, 2)).toBe('Добавить фото (от 2 до 4, загружено: 2)')
        expect(formatPhotoRequirementLabel({ is_photo_required: true, min_photos: 3, max_photos: 3 }, 1)).toBe('Добавить фото (3 шт., загружено: 1)')
        expect(formatPhotoRequirementLabel({ is_photo_required: true, min_photos: 2, max_photos: null }, 0)).toBe('Добавить фото (минимум 2)')
    })
})
