import { cn } from "@/lib/utils"
import React from "react"
import Link from "next/link"
import { ArrowUpRight, ChevronLeft, Search } from "lucide-react"
import { Input } from "@/components/ui/input"

export type SemanticTone = "neutral" | "info" | "success" | "warning" | "danger"

interface PageShellProps extends React.HTMLAttributes<HTMLDivElement> {
    children: React.ReactNode
    maxWidth?: "full" | "xl" | "2xl" | "3xl" | "4xl" | "5xl" | "6xl" | "7xl"
}

export function PageShell({ children, className, maxWidth = "6xl", ...props }: PageShellProps) {
    const maxWidthClass = {
        full: "max-w-full",
        xl: "max-w-xl",
        "2xl": "max-w-2xl",
        "3xl": "max-w-3xl",
        "4xl": "max-w-4xl",
        "5xl": "max-w-5xl",
        "6xl": "max-w-6xl",
        "7xl": "max-w-7xl",
    }[maxWidth]

    return (
        <div className="flex-1 min-h-full bg-[#FAFAFA] font-sans text-slate-900 selection:bg-black/10 px-4 pt-5 pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:px-6 sm:pt-8 md:px-8 md:py-10 lg:py-14">
            <div className={cn("mx-auto w-full space-y-6 sm:space-y-8", maxWidthClass, className)} {...props}>
                {children}
            </div>
        </div>
    )
}

export function MobileActionBar({
    children,
    className,
}: {
    children: React.ReactNode
    className?: string
}) {
    return (
        <div
            style={{ margin: 0 }}
            className={cn(
                "fixed inset-x-0 bottom-0 z-40 m-0! border-t border-slate-200/90 bg-white/95 px-4 pt-2.5 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur-md md:hidden",
                className
            )}
        >
            <div className="mx-auto flex max-w-lg items-center gap-2">
                {children}
            </div>
        </div>
    )
}

interface PageHeaderProps extends React.HTMLAttributes<HTMLDivElement> {
    title: string
    description?: React.ReactNode
    backHref?: string
    backLabel?: string
    mobileActions?: React.ReactNode
    hideMobileBar?: boolean
    children?: React.ReactNode
}

export function PageHeader({
    title,
    description,
    backHref,
    backLabel = "Назад",
    mobileActions,
    hideMobileBar = false,
    children,
    className,
    ...props
}: PageHeaderProps) {
    const mobileContent = mobileActions !== undefined ? mobileActions : children
    const hasMobileBar = !hideMobileBar && Boolean(backHref || mobileContent)

    return (
        <>
            <div className={cn("space-y-3", className)} {...props}>
                {backHref && (
                    <Link
                        href={backHref}
                        className="hidden md:inline-flex items-center gap-1 text-xs font-medium text-slate-500 transition-colors hover:text-slate-900"
                    >
                        <ChevronLeft className="h-3.5 w-3.5" />
                        <span>{backLabel}</span>
                    </Link>
                )}
                <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
                    <div className="min-w-0">
                        <h1 className="text-2xl sm:text-3xl md:text-4xl lg:text-5xl font-bold tracking-tight text-slate-900">
                            {title}
                        </h1>
                        {description && (
                            <p className="mt-1 text-xs sm:text-sm font-medium text-slate-500">
                                {description}
                            </p>
                        )}
                    </div>
                    {children && (
                        <div
                            className={cn(
                                "flex-wrap items-center gap-2 md:w-auto md:justify-end",
                                hasMobileBar ? "hidden md:flex" : "flex w-full"
                            )}
                        >
                            {children}
                        </div>
                    )}
                </div>
            </div>

            {hasMobileBar && (
                <MobileActionBar>
                    {backHref && (
                        <Link
                            href={backHref}
                            className={cn(
                                "inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 transition-all hover:bg-slate-50 active:scale-[0.98]",
                                mobileContent ? "shrink-0" : "flex-1"
                            )}
                        >
                            <ChevronLeft className="h-4 w-4" />
                            <span>Назад</span>
                        </Link>
                    )}
                    {mobileContent && (
                        <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
                            {mobileContent}
                        </div>
                    )}
                </MobileActionBar>
            )}
        </>
    )
}

const STAT_VALUE_TONE: Record<SemanticTone, string> = {
    neutral: "text-slate-900",
    info: "text-blue-600",
    success: "text-emerald-600",
    warning: "text-amber-600",
    danger: "text-rose-600",
}

interface StatCardProps {
    label: string
    value: React.ReactNode
    tone?: SemanticTone
    hint?: string
    description?: string
    href?: string
    className?: string
}

export function StatCard({
    label,
    value,
    tone = "neutral",
    hint,
    description,
    href,
    className,
}: StatCardProps) {
    const content = (
        <>
            <p className="text-[11px] font-bold uppercase tracking-widest text-slate-400">
                {label}
            </p>
            <div className="mt-3 flex items-baseline gap-2">
                <span className={cn("text-2xl sm:text-3xl font-bold tracking-tight tabular-nums", STAT_VALUE_TONE[tone])}>
                    {value}
                </span>
                {hint && (
                    <span className={cn("text-xs font-semibold", STAT_VALUE_TONE[tone])}>
                        {hint}
                    </span>
                )}
            </div>
            {description && (
                <p className="mt-1.5 text-xs text-slate-500 leading-relaxed">
                    {description}
                </p>
            )}
        </>
    )

    const baseClass = cn(
        "flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 sm:p-5",
        href && "group transition-all hover:border-slate-300 active:scale-[0.99]",
        className
    )

    if (href) {
        return (
            <Link href={href} className={baseClass}>
                {content}
            </Link>
        )
    }

    return <div className={baseClass}>{content}</div>
}

export function FilterBar({
    children,
    className,
    ...props
}: React.HTMLAttributes<HTMLDivElement>) {
    return (
        <div
            className={cn(
                "rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-4 space-y-3",
                className
            )}
            {...props}
        >
            {children}
        </div>
    )
}

export interface PillTabItem {
    value: string
    label: string
    count?: number
}

interface PillTabsProps {
    items: readonly PillTabItem[]
    value: string
    onChange: (value: string) => void
    className?: string
    fullWidthOnMobile?: boolean
}

export function PillTabs({
    items,
    value,
    onChange,
    className,
    fullWidthOnMobile = false,
}: PillTabsProps) {
    return (
        <div
            role="tablist"
            className={cn(
                "inline-flex max-w-full items-center gap-1 overflow-x-auto no-scrollbar rounded-xl border border-slate-200 bg-white p-1",
                fullWidthOnMobile && "w-full sm:w-auto",
                className
            )}
        >
            {items.map((item) => {
                const active = item.value === value
                return (
                    <button
                        key={item.value}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => onChange(item.value)}
                        className={cn(
                            "inline-flex min-h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 text-xs font-medium transition-all cursor-pointer active:scale-[0.98]",
                            fullWidthOnMobile && "flex-1 sm:flex-none",
                            active
                                ? "bg-slate-900 font-semibold text-white"
                                : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                        )}
                    >
                        <span>{item.label}</span>
                        {typeof item.count === "number" && item.count > 0 && (
                            <span
                                className={cn(
                                    "rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums",
                                    active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"
                                )}
                            >
                                {item.count}
                            </span>
                        )}
                    </button>
                )
            })}
        </div>
    )
}

const DOT_COLOR: Record<SemanticTone, string> = {
    neutral: "bg-slate-300",
    info: "bg-blue-500",
    success: "bg-emerald-500",
    warning: "bg-amber-500",
    danger: "bg-rose-500",
}

const DOT_TEXT_COLOR: Record<SemanticTone, string> = {
    neutral: "text-slate-500",
    info: "text-blue-700",
    success: "text-emerald-700",
    warning: "text-amber-700",
    danger: "text-rose-600",
}

export function StatusDot({
    tone = "neutral",
    children,
    className,
}: {
    tone?: SemanticTone
    children: React.ReactNode
    className?: string
}) {
    return (
        <span className={cn("inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap", DOT_TEXT_COLOR[tone], className)}>
            <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", DOT_COLOR[tone])} />
            <span>{children}</span>
        </span>
    )
}

const PILL_TONE: Record<SemanticTone, string> = {
    neutral: "bg-slate-100 text-slate-700",
    info: "bg-blue-50 text-blue-700",
    success: "bg-emerald-50 text-emerald-700",
    warning: "bg-amber-50 text-amber-700",
    danger: "bg-rose-50 text-rose-700",
}

export function StatusPill({
    tone = "neutral",
    children,
    className,
}: {
    tone?: SemanticTone
    children: React.ReactNode
    className?: string
}) {
    return (
        <span
            className={cn(
                "inline-flex shrink-0 items-center rounded-lg px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap",
                PILL_TONE[tone],
                className
            )}
        >
            {children}
        </span>
    )
}

export function EmptyState({
    title,
    description,
    action,
    className,
}: {
    title: string
    description?: string
    action?: React.ReactNode
    className?: string
}) {
    return (
        <div
            className={cn(
                "flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white px-6 py-14 text-center",
                className
            )}
        >
            <p className="text-base font-semibold text-slate-900">{title}</p>
            {description && (
                <p className="mt-1 max-w-md text-xs sm:text-sm text-slate-500">
                    {description}
                </p>
            )}
            {action && <div className="mt-5">{action}</div>}
        </div>
    )
}

interface PageToolbarProps extends React.HTMLAttributes<HTMLDivElement> {
    children: React.ReactNode
}

export function PageToolbar({ children, className, ...props }: PageToolbarProps) {
    return (
        <div className={cn("flex flex-col gap-3 sm:gap-4", className)} {...props}>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                {children}
            </div>
            <div className="h-px bg-slate-200/80" />
        </div>
    )
}

interface ToolbarGroupProps extends React.HTMLAttributes<HTMLDivElement> {
    children: React.ReactNode
    align?: "start" | "end"
}

export function ToolbarGroup({ children, className, align = "start", ...props }: ToolbarGroupProps) {
    return (
        <div
            className={cn(
                "flex flex-wrap items-center gap-2 w-full sm:w-auto",
                align === "end" ? "sm:ml-auto" : "",
                className
            )}
            {...props}
        >
            {children}
        </div>
    )
}

interface SearchInputProps extends React.ComponentProps<typeof Input> {
    placeholder?: string
}

export function SearchInput({ className, ...props }: SearchInputProps) {
    return (
        <div className="relative w-full">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
                type="search"
                className={cn("pl-10 bg-[#FAFAFA] focus-visible:bg-white", className)}
                {...props}
            />
        </div>
    )
}

export function ListRowsSkeleton({
    count = 4,
    className,
}: {
    count?: number
    className?: string
}) {
    return (
        <div className={cn("space-y-3", className)}>
            {Array.from({ length: count }).map((_, i) => (
                <div
                    key={i}
                    className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 animate-pulse"
                >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="space-y-2 flex-1">
                            <div className="h-4 w-40 rounded-lg bg-slate-200/80" />
                            <div className="h-3 w-56 max-w-full rounded-md bg-slate-100" />
                        </div>
                        <div className="flex items-center gap-3">
                            <div className="h-3.5 w-20 rounded-md bg-slate-100" />
                            <div className="h-3.5 w-16 rounded-md bg-slate-100" />
                        </div>
                    </div>
                </div>
            ))}
        </div>
    )
}

export function PageSkeleton({
    variant = "list",
    statsCount = 4,
    rowsCount = 5,
    maxWidth = "6xl",
}: {
    variant?: "list" | "grid" | "detail"
    statsCount?: number
    rowsCount?: number
    maxWidth?: PageShellProps["maxWidth"]
}) {
    return (
        <PageShell maxWidth={maxWidth}>
            <div className="space-y-6 animate-pulse">
                {/* Header skeleton */}
                <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
                    <div className="space-y-2.5">
                        <div className="h-8 sm:h-10 md:h-12 w-52 sm:w-72 rounded-xl bg-slate-200/80" />
                        <div className="h-3.5 sm:h-4 w-64 sm:w-96 max-w-full rounded-lg bg-slate-200/50" />
                    </div>
                    <div className="hidden md:flex items-center gap-2">
                        <div className="h-10 w-32 rounded-xl bg-slate-200/70" />
                    </div>
                </div>

                {variant === "list" && (
                    <>
                        {statsCount > 0 && (
                            <div
                                className={cn(
                                    "grid grid-cols-2 gap-3 sm:gap-4",
                                    statsCount >= 5 ? "lg:grid-cols-5" : "lg:grid-cols-4"
                                )}
                            >
                                {Array.from({ length: statsCount }).map((_, i) => (
                                    <div
                                        key={i}
                                        className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3"
                                    >
                                        <div className="h-3 w-20 rounded bg-slate-100" />
                                        <div className="h-8 w-16 rounded-lg bg-slate-200/80" />
                                    </div>
                                ))}
                            </div>
                        )}
                        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-4 space-y-3">
                            <div className="h-10 w-full rounded-xl bg-slate-100" />
                            <div className="flex gap-2">
                                <div className="h-9 w-24 rounded-lg bg-slate-100" />
                                <div className="h-9 w-24 rounded-lg bg-slate-100" />
                                <div className="h-9 w-24 rounded-lg bg-slate-100" />
                            </div>
                        </div>
                        <ListRowsSkeleton count={rowsCount} />
                    </>
                )}

                {variant === "grid" && (
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                        {Array.from({ length: rowsCount }).map((_, i) => (
                            <div
                                key={i}
                                className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3"
                            >
                                <div className="flex items-center justify-between">
                                    <div className="h-4 w-24 rounded bg-slate-200/80" />
                                    <div className="h-3.5 w-14 rounded bg-slate-100" />
                                </div>
                                <div className="space-y-2 pt-2">
                                    <div className="h-14 w-full rounded-xl bg-slate-100/80" />
                                    <div className="h-14 w-full rounded-xl bg-slate-100/80" />
                                    <div className="h-14 w-full rounded-xl bg-slate-100/80" />
                                </div>
                            </div>
                        ))}
                    </div>
                )}

                {variant === "detail" && (
                    <>
                        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
                            <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
                                <div className="h-4 w-36 rounded bg-slate-200/80" />
                                <div className="h-3.5 w-full rounded bg-slate-100" />
                                <div className="h-3.5 w-4/5 rounded bg-slate-100" />
                                <div className="grid grid-cols-2 gap-3 pt-2">
                                    <div className="h-10 rounded-xl bg-slate-100" />
                                    <div className="h-10 rounded-xl bg-slate-100" />
                                </div>
                            </div>
                            <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
                                <div className="h-3 w-28 rounded bg-slate-100" />
                                <div className="h-10 w-full rounded-xl bg-slate-100" />
                                <div className="h-10 w-full rounded-xl bg-slate-100" />
                            </div>
                        </div>
                    </>
                )}
            </div>
        </PageShell>
    )
}
