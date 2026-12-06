import { describe, expect, it } from "vitest"
import { WIKI_ARTICLES, WIKI_CATEGORIES, filterWikiArticles } from "./wiki-data"

describe("Help Wiki integrity & search", () => {
  it("validates category and relatedIds links without broken references", () => {
    const categoryIds = new Set(WIKI_CATEGORIES.map((c) => c.id))
    const articleIds = new Set(WIKI_ARTICLES.map((a) => a.id))

    expect(articleIds.size).toBe(WIKI_ARTICLES.length)

    for (const article of WIKI_ARTICLES) {
      expect(categoryIds.has(article.categoryId)).toBe(true)
      expect(article.scenarios.length).toBeGreaterThan(0)
      for (const s of article.scenarios) {
        expect(s.steps.length).toBeGreaterThan(0)
      }
      for (const relId of article.relatedIds ?? []) {
        expect(articleIds.has(relId)).toBe(true)
      }
    }
  })

  it("filters by role and multi-word Russian search with е/ё normalization", () => {
    const ownerOnly = filterWikiArticles(WIKI_ARTICLES, "owner", "")
    expect(ownerOnly.length).toBeGreaterThan(0)
    expect(ownerOnly.every((a) => a.role === "owner")).toBe(true)

    const posBlocked = filterWikiArticles(
      WIKI_ARTICLES,
      "employee",
      "слепой подсчет бар"
    )
    expect(posBlocked.some((a) => a.id === "emp-close-shift")).toBe(true)

    const reportSearch = filterWikiArticles(
      WIKI_ARTICLES,
      "all",
      "конструктор отчета"
    )
    expect(reportSearch.some((a) => a.id === "owner-report-builder")).toBe(true)
  })
})
