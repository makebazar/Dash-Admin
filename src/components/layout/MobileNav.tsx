"use client"

import { Menu, MessageSquare } from "lucide-react"
import { Sheet, SheetContent, SheetTrigger, SheetTitle } from "@/components/ui/sheet"
import { useEffect, useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import * as VisuallyHidden from "@radix-ui/react-visually-hidden"

export function MobileNav({
    children,
    clubName,
}: {
    children: React.ReactNode
    clubName?: string | null
}) {
    const [open, setOpen] = useState(false)
    const [unreadChatCount, setUnreadChatCount] = useState(0)
    const pathname = usePathname()

    const clubMatch = pathname?.match(/^\/clubs\/([^/]+)/)
    const clubId = clubMatch?.[1] || null
    const isChatPage = Boolean(clubId && pathname?.startsWith(`/clubs/${clubId}/chat`))

    useEffect(() => {
        if (!clubId || isChatPage) return
        let cancelled = false
        fetch(`/api/clubs/${clubId}/chat/topics`)
            .then((r) => (r.ok ? r.json() : null))
            .then((data) => {
                if (cancelled || !Array.isArray(data?.topics)) return
                const total = data.topics.reduce(
                    (sum: number, t: { unreadCount?: number }) => sum + (Number(t.unreadCount) || 0),
                    0
                )
                setUnreadChatCount(total)
            })
            .catch(() => {})
        return () => {
            cancelled = true
        }
    }, [clubId, isChatPage, pathname])

    // Hide mobile chrome on full-screen chat, review details, and checklist editor
    if (
        isChatPage ||
        (pathname?.includes('/reviews/') && pathname?.split('/').length > 4) ||
        (pathname?.includes('/settings/checklists/') && pathname?.split('/').length > 5)
    ) {
        return null
    }

    return (
        <>
            <header className="fixed inset-x-0 top-0 z-40 flex h-[calc(3.5rem+env(safe-area-inset-top))] items-center justify-between border-b border-slate-200/80 bg-white/95 px-3 pt-[env(safe-area-inset-top)] backdrop-blur-md md:hidden">
                <div className="flex min-w-0 items-center gap-2">
                    <Sheet open={open} onOpenChange={setOpen}>
                        <SheetTrigger asChild>
                            <button
                                type="button"
                                aria-label="Открыть меню"
                                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-700 transition-colors hover:bg-slate-100 active:scale-95"
                            >
                                <Menu className="h-5 w-5" />
                            </button>
                        </SheetTrigger>
                        <SheetContent side="left" className="w-[85vw] max-w-80 border-r border-slate-200 p-0">
                            <VisuallyHidden.Root>
                                <SheetTitle>Навигация</SheetTitle>
                            </VisuallyHidden.Root>
                            <div
                                className="h-full"
                                onClick={(e) => {
                                    if (
                                        (e.target as HTMLElement).closest('a') ||
                                        (e.target as HTMLElement).closest('button')
                                    ) {
                                        setOpen(false)
                                    }
                                }}
                            >
                                {children}
                            </div>
                        </SheetContent>
                    </Sheet>
                    <Link href={clubId ? `/clubs/${clubId}` : "/dashboard"} className="min-w-0">
                        <span className="block truncate text-sm font-bold tracking-tight text-slate-900">
                            {clubName || "DashAdmin"}
                        </span>
                    </Link>
                </div>

                {clubId && (
                    <Link
                        href={`/clubs/${clubId}/chat`}
                        aria-label="Чат клуба"
                        className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-700 transition-colors hover:bg-slate-100 active:scale-95"
                    >
                        <MessageSquare className="h-5 w-5" />
                        {unreadChatCount > 0 && (
                            <span className="absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-slate-900 px-1 text-[10px] font-bold tabular-nums text-white">
                                {unreadChatCount > 99 ? "99+" : unreadChatCount}
                            </span>
                        )}
                    </Link>
                )}
            </header>
            <div className="h-[calc(3.5rem+env(safe-area-inset-top))] shrink-0 md:hidden" aria-hidden="true" />
        </>
    )
}
