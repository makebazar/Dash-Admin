"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Headphones,
  Link2,
  Zap,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import {
  EmptyState,
  PillTabs,
  SearchInput,
  StatusPill,
} from "@/components/layout/PageShell"
import {
  WIKI_ARTICLES,
  WIKI_CATEGORIES,
  filterWikiArticles,
  type RoleFilter,
  type WikiArticle,
} from "./wiki-data"

export default function HelpWikiPage() {
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("all")
  const [searchQuery, setSearchQuery] = useState("")
  const [selectedId, setSelectedId] = useState<string>(WIKI_ARTICLES[0].id)
  const [mobileReading, setMobileReading] = useState(false)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [cabinetHref, setCabinetHref] = useState<{ href: string; label: string }>({
    href: "/login",
    label: "Войти",
  })

  // Hydrate initial role & article from URL (?role=employee&article=... or #article-id) and sync on Back/Forward
  useEffect(() => {
    const syncFromUrl = () => {
      const params = new URLSearchParams(window.location.search)
      const roleParam = params.get("role")
      const hashId = window.location.hash.replace(/^#/, "")
      const articleParam = params.get("article") || hashId

      if (roleParam === "owner" || roleParam === "employee") {
        setRoleFilter(roleParam)
        const firstForRole = WIKI_ARTICLES.find((a) => a.role === roleParam)
        if (firstForRole && !articleParam) {
          setSelectedId(firstForRole.id)
        }
      }

      if (articleParam) {
        const target = WIKI_ARTICLES.find((a) => a.id === articleParam)
        if (target) {
          setSelectedId(target.id)
          setMobileReading(true)
          if (roleParam !== "owner" && roleParam !== "employee") {
            setRoleFilter("all")
          }
        }
      }
    }

    syncFromUrl()
    window.addEventListener("hashchange", syncFromUrl)
    window.addEventListener("popstate", syncFromUrl)

    const initialRole = new URLSearchParams(window.location.search).get("role")

    // Detect logged-in user for quick return button
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data?.user) return
        const hasOwned = Array.isArray(data.ownedClubs) && data.ownedClubs.length > 0
        const hasEmp = Array.isArray(data.employeeClubs) && data.employeeClubs.length > 0
        if (initialRole === "employee" && hasEmp) {
          setCabinetHref({ href: "/employee/dashboard", label: "В рабочий кабинет" })
        } else if (hasOwned) {
          setCabinetHref({ href: "/dashboard", label: "В кабинет" })
        } else if (hasEmp) {
          setCabinetHref({ href: "/employee/dashboard", label: "В рабочий кабинет" })
        }
      })
      .catch(() => {})

    return () => {
      window.removeEventListener("hashchange", syncFromUrl)
      window.removeEventListener("popstate", syncFromUrl)
    }
  }, [])

  const filteredArticles = useMemo(
    () => filterWikiArticles(WIKI_ARTICLES, roleFilter, searchQuery),
    [roleFilter, searchQuery]
  )

  const visibleCategories = useMemo(() => {
    const activeCatIds = new Set(filteredArticles.map((a) => a.categoryId))
    return WIKI_CATEGORIES.filter((c) => activeCatIds.has(c.id))
  }, [filteredArticles])

  const activeArticle = useMemo(() => {
    return (
      filteredArticles.find((a) => a.id === selectedId) ??
      filteredArticles[0] ??
      null
    )
  }, [filteredArticles, selectedId])

  const activeIndex = activeArticle
    ? filteredArticles.findIndex((a) => a.id === activeArticle.id)
    : -1
  const prevArticle = activeIndex > 0 ? filteredArticles[activeIndex - 1] : null
  const nextArticle =
    activeIndex >= 0 && activeIndex < filteredArticles.length - 1
      ? filteredArticles[activeIndex + 1]
      : null

  const selectArticle = (article: WikiArticle, openMobile = true) => {
    setSelectedId(article.id)
    if (openMobile) setMobileReading(true)
    const url = new URL(window.location.href)
    url.hash = article.id
    window.history.replaceState(null, "", url.toString())
    window.scrollTo({ top: 0, behavior: "smooth" })
  }

  const handleRoleChange = (nextRole: string) => {
    const role = nextRole as RoleFilter
    setRoleFilter(role)
    setMobileReading(false)
    const url = new URL(window.location.href)
    if (role === "all") url.searchParams.delete("role")
    else url.searchParams.set("role", role)
    window.history.replaceState(null, "", url.toString())

    const nextMatching = filterWikiArticles(WIKI_ARTICLES, role, searchQuery)
    if (nextMatching.length > 0 && !nextMatching.some((a) => a.id === selectedId)) {
      setSelectedId(nextMatching[0].id)
    }
  }

  const handleCopyLink = async (article: WikiArticle) => {
    const shareUrl = `${window.location.origin}/help?role=${article.role}#${article.id}`
    try {
      await navigator.clipboard.writeText(shareUrl)
      setCopiedId(article.id)
      setTimeout(() => setCopiedId((prev) => (prev === article.id ? null : prev)), 2000)
    } catch {
      // Clipboard unavailable in insecure context
    }
  }

  const roleTabs = useMemo(
    () => [
      { value: "all", label: "Все разделы", count: WIKI_ARTICLES.length },
      {
        value: "owner",
        label: "Владельцу и управляющему",
        count: WIKI_ARTICLES.filter((a) => a.role === "owner").length,
      },
      {
        value: "employee",
        label: "Сотруднику смены",
        count: WIKI_ARTICLES.filter((a) => a.role === "employee").length,
      },
    ],
    []
  )

  return (
    <div className="min-h-screen bg-[#FAFAFA] font-sans text-slate-900 selection:bg-black/10">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 md:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <Link href="/" className="flex items-center gap-2 shrink-0">
              <Zap className="h-5 w-5 fill-slate-900 text-slate-900" />
              <span className="text-[17px] font-bold tracking-[-0.03em] text-slate-900">
                Dash<span className="text-slate-500 font-semibold">Admin</span>
              </span>
            </Link>
            <span className="text-slate-300">/</span>
            <span className="truncate text-sm font-medium text-slate-600">
              Руководство
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              asChild
              variant="outline"
              className="h-9 rounded-xl border-slate-200 px-3 text-xs font-medium text-slate-700"
            >
              <Link href="/support">
                <Headphones className="mr-1.5 h-3.5 w-3.5" />
                <span className="hidden sm:inline">Поддержка</span>
              </Link>
            </Button>
            <Button
              asChild
              className="h-9 rounded-xl bg-slate-900 px-3.5 text-xs font-medium text-white hover:bg-slate-800"
            >
              <Link href={cabinetHref.href}>{cabinetHref.label}</Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pt-6 pb-20 sm:px-6 sm:pt-8 md:px-8 md:py-10 space-y-6">
        {/* Hero & Search Controls */}
        <div className={cn("space-y-5", mobileReading && "hidden lg:block")}>
          <div>
            <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold tracking-tight text-slate-900">
              Руководство по DashAdmin
            </h1>
            <p className="mt-1.5 text-xs sm:text-sm font-medium text-slate-500 max-w-2xl">
              Пошаговые инструкции по настройке клуба, финансам, зарплатам KPI, складу, кассе и работе на смене.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-4 space-y-3">
            <SearchInput
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value)
                setMobileReading(false)
              }}
              placeholder="Найти инструкцию: например «открыть смену», «касса заблокирована», «KPI», «SmartShell»..."
            />
            <div className="flex items-center justify-between gap-2 overflow-x-auto no-scrollbar">
              <PillTabs
                items={roleTabs}
                value={roleFilter}
                onChange={handleRoleChange}
              />
            </div>
          </div>
        </div>

        {filteredArticles.length === 0 ? (
          <EmptyState
            title="Инструкции не найдены"
            description="Попробуйте изменить поисковый запрос или переключить фильтр роли на «Все разделы»."
            action={
              <Button
                variant="outline"
                className="rounded-xl"
                onClick={() => {
                  setSearchQuery("")
                  setRoleFilter("all")
                }}
              >
                Сбросить фильтры
              </Button>
            }
          />
        ) : (
          <div className="grid gap-6 lg:grid-cols-[310px_minmax(0,1fr)] lg:items-start">
            {/* Left Navigation Sidebar / Mobile Directory */}
            <aside
              className={cn(
                "space-y-4 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto lg:pr-1 [scrollbar-width:thin]",
                mobileReading ? "hidden lg:block" : "block"
              )}
            >
              {visibleCategories.map((category) => {
                const catArticles = filteredArticles.filter(
                  (a) => a.categoryId === category.id
                )
                if (catArticles.length === 0) return null

                return (
                  <div
                    key={category.id}
                    className="rounded-2xl border border-slate-200 bg-white overflow-hidden"
                  >
                    <div className="border-b border-slate-100 px-4 py-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-900">
                          {category.title}
                        </span>
                        <StatusPill
                          tone={category.role === "owner" ? "neutral" : "info"}
                        >
                          {category.role === "owner" ? "Управление" : "Смена"}
                        </StatusPill>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {category.description}
                      </p>
                    </div>

                    <div className="divide-y divide-slate-100">
                      {catArticles.map((article) => {
                        const isActive = activeArticle?.id === article.id
                        return (
                          <button
                            key={article.id}
                            type="button"
                            onClick={() => selectArticle(article, true)}
                            className={cn(
                              "flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors cursor-pointer",
                              isActive
                                ? "lg:bg-slate-900 lg:text-white bg-white text-slate-900 hover:bg-slate-50 lg:hover:bg-slate-900"
                                : "text-slate-700 hover:bg-slate-50"
                            )}
                          >
                            <div className="min-w-0">
                              <div className="text-[13px] font-medium leading-snug">
                                {article.title}
                              </div>
                              <div
                                className={cn(
                                  "mt-0.5 truncate text-[11px] lg:hidden",
                                  "text-slate-500"
                                )}
                              >
                                {article.summary}
                              </div>
                            </div>
                            <ChevronRight
                              className={cn(
                                "h-4 w-4 shrink-0",
                                isActive
                                  ? "text-slate-400 lg:text-white/70"
                                  : "text-slate-300"
                              )}
                            />
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )
              })}
            </aside>

            {/* Right Article Reader */}
            {activeArticle && (
              <article
                className={cn(
                  "space-y-5 min-w-0",
                  !mobileReading ? "hidden lg:block" : "block"
                )}
              >
                {/* Mobile Back Button */}
                <div className="lg:hidden">
                  <button
                    type="button"
                    onClick={() => setMobileReading(false)}
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 active:scale-[0.98]"
                  >
                    <ChevronLeft className="h-4 w-4" />
                    Все разделы руководства
                  </button>
                </div>

                {/* Article Header Block */}
                <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-7">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusPill
                        tone={activeArticle.role === "owner" ? "neutral" : "info"}
                      >
                        {activeArticle.role === "owner"
                          ? "Владельцу и управляющему"
                          : "Сотруднику смены"}
                      </StatusPill>
                      <span className="rounded-lg bg-slate-100 px-2.5 py-0.5 font-mono text-[11px] font-medium text-slate-600">
                        {activeArticle.uiPath}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleCopyLink(activeArticle)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
                      title="Скопировать прямую ссылку на эту инструкцию"
                    >
                      {copiedId === activeArticle.id ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                          <span className="text-emerald-700">Скопировано</span>
                        </>
                      ) : (
                        <>
                          <Link2 className="h-3.5 w-3.5" />
                          <span>Ссылка</span>
                        </>
                      )}
                    </button>
                  </div>

                  <h2 className="mt-4 text-xl sm:text-2xl md:text-3xl font-bold tracking-tight text-slate-900">
                    {activeArticle.title}
                  </h2>
                  <p className="mt-2 text-sm sm:text-[15px] leading-relaxed text-slate-600">
                    {activeArticle.summary}
                  </p>
                </div>

                {/* Step-by-step Scenarios */}
                {activeArticle.scenarios.map((scenario, idx) => (
                  <section
                    key={idx}
                    className="rounded-2xl border border-slate-200 bg-white overflow-hidden"
                  >
                    <div className="border-b border-slate-100 px-5 py-4 sm:px-7">
                      <h3 className="text-base sm:text-lg font-semibold text-slate-900">
                        {scenario.title}
                      </h3>
                    </div>

                    <ol className="divide-y divide-slate-100">
                      {scenario.steps.map((step, stepIdx) => (
                        <li
                          key={stepIdx}
                          className="flex items-start gap-3.5 px-5 py-3.5 sm:px-7 sm:py-4"
                        >
                          <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-slate-100 font-mono text-xs font-bold tabular-nums text-slate-700">
                            {stepIdx + 1}
                          </span>
                          <p className="text-sm sm:text-[14.5px] leading-relaxed text-slate-700">
                            {step}
                          </p>
                        </li>
                      ))}
                    </ol>
                  </section>
                ))}

                {/* Practical Tips & Warnings */}
                {activeArticle.tips && activeArticle.tips.length > 0 && (
                  <div className="space-y-3">
                    {activeArticle.tips.map((tip, idx) => (
                      <div
                        key={idx}
                        className={cn(
                          "rounded-2xl border px-5 py-4 sm:px-6",
                          tip.tone === "warning"
                            ? "border-amber-200 bg-amber-50/60 text-amber-950"
                            : "border-slate-200 bg-white text-slate-900"
                        )}
                      >
                        <div className="flex items-center gap-2">
                          <StatusPill
                            tone={tip.tone === "warning" ? "warning" : "info"}
                          >
                            {tip.tone === "warning" ? "Важно" : "На заметку"}
                          </StatusPill>
                          <span className="text-sm font-semibold">
                            {tip.title}
                          </span>
                        </div>
                        <p className="mt-2 text-xs sm:text-sm leading-relaxed text-slate-600">
                          {tip.text}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                {/* Related Articles */}
                {activeArticle.relatedIds && activeArticle.relatedIds.length > 0 && (
                  <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
                    <div className="border-b border-slate-100 px-5 py-3 sm:px-7">
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                        Связанные разделы
                      </span>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {activeArticle.relatedIds.map((relId) => {
                        const rel = WIKI_ARTICLES.find((a) => a.id === relId)
                        if (!rel) return null
                        return (
                          <button
                            key={rel.id}
                            type="button"
                            onClick={() => {
                              if (
                                roleFilter !== "all" &&
                                roleFilter !== rel.role
                              ) {
                                setRoleFilter("all")
                              }
                              selectArticle(rel, true)
                            }}
                            className="flex w-full items-center justify-between gap-3 px-5 py-3 sm:px-7 text-left hover:bg-slate-50 transition-colors cursor-pointer"
                          >
                            <div className="min-w-0">
                              <span className="text-sm font-medium text-slate-800">
                                {rel.title}
                              </span>
                            </div>
                            <StatusPill
                              tone={rel.role === "owner" ? "neutral" : "info"}
                            >
                              {rel.role === "owner" ? "Управление" : "Смена"}
                            </StatusPill>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}

                {/* Prev / Next Footer Navigation */}
                <div className="grid gap-3 sm:grid-cols-2 pt-2">
                  {prevArticle ? (
                    <button
                      type="button"
                      onClick={() => selectArticle(prevArticle, true)}
                      className="flex flex-col items-start rounded-2xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-slate-300 cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        <ArrowLeft className="h-3 w-3" />
                        Предыдущая
                      </span>
                      <span className="mt-1 text-sm font-semibold text-slate-900 line-clamp-1">
                        {prevArticle.title}
                      </span>
                    </button>
                  ) : (
                    <div className="hidden sm:block" />
                  )}

                  {nextArticle && (
                    <button
                      type="button"
                      onClick={() => selectArticle(nextArticle, true)}
                      className="flex flex-col items-end rounded-2xl border border-slate-200 bg-white p-4 text-right transition-colors hover:border-slate-300 cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        Следующая
                        <ArrowRight className="h-3 w-3" />
                      </span>
                      <span className="mt-1 text-sm font-semibold text-slate-900 line-clamp-1">
                        {nextArticle.title}
                      </span>
                    </button>
                  )}
                </div>
              </article>
            )}
          </div>
        )}
      </main>
    </div>
  )
}
