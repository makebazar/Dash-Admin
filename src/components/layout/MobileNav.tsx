"use client"

import { Clock, LayoutDashboard, Menu, MessageSquare } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetTrigger, SheetTitle } from "@/components/ui/sheet"
import { useEffect, useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import * as VisuallyHidden from "@radix-ui/react-visually-hidden"
import { cn } from "@/lib/utils"

export function MobileNav({ children }: { children: React.ReactNode }) {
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

    const isDashboard = pathname === `/clubs/${clubId}`
    const isShifts = Boolean(clubId && pathname?.startsWith(`/clubs/${clubId}/shifts`))

    return (
        <>
            <div className="flex items-center justify-between px-3 py-2.5 border-b md:hidden bg-background sticky top-0 z-40">
                <div className="flex items-center">
                    <Sheet open={open} onOpenChange={setOpen}>
                        <SheetTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-9 w-9">
                                <Menu className="h-5 w-5" />
                            </Button>
                        </SheetTrigger>
                        <SheetContent side="left" className="p-0 w-80">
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
                    <span className="ml-2.5 font-semibold text-base tracking-tight">DashAdmin</span>
                </div>

                {clubId && (
                    <Link
                        href={`/clubs/${clubId}/chat`}
                        aria-label="Чат клуба"
                        className="relative flex h-9 w-9 items-center justify-center rounded-lg text-foreground hover:bg-muted transition-colors"
                    >
                        <MessageSquare className="h-5 w-5" />
                        {unreadChatCount > 0 && (
                            <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-foreground px-1 text-[10px] font-semibold tabular-nums text-background">
                                {unreadChatCount > 99 ? "99+" : unreadChatCount}
                            </span>
                        )}
                    </Link>
                )}
            </div>

            {/* Mobile Bottom Tab Bar for 1-tap access */}
            {clubId && (
                <nav className="fixed bottom-0 left-0 right-0 z-40 grid grid-cols-4 border-t border-border bg-background/95 backdrop-blur-md md:hidden">
                    <Link
                        href={`/clubs/${clubId}`}
                        className={cn(
                            "flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium transition-colors",
                            isDashboard ? "text-foreground" : "text-muted-foreground"
                        )}
                    >
                        <LayoutDashboard className="h-5 w-5" />
                        <span>Дашборд</span>
                    </Link>
                    <Link
                        href={`/clubs/${clubId}/shifts`}
                        className={cn(
                            "flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium transition-colors",
                            isShifts ? "text-foreground" : "text-muted-foreground"
                        )}
                    >
                        <Clock className="h-5 w-5" />
                        <span>Смены</span>
                    </Link>
                    <Link
                        href={`/clubs/${clubId}/chat`}
                        className="relative flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium text-muted-foreground hover:text-foreground transition-colors"
                    >
                        <span className="relative">
                            <MessageSquare className="h-5 w-5" />
                            {unreadChatCount > 0 && (
                                <span className="absolute -top-1 -right-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-foreground px-1 text-[9.5px] font-semibold tabular-nums text-background">
                                    {unreadChatCount > 99 ? "99+" : unreadChatCount}
                                </span>
                            )}
                        </span>
                        <span>Чат</span>
                    </Link>
                    <button
                        type="button"
                        onClick={() => setOpen(true)}
                        className="flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium text-muted-foreground hover:text-foreground transition-colors"
                    >
                        <Menu className="h-5 w-5" />
                        <span>Меню</span>
                    </button>
                </nav>
            )}
        </>
    )
}
