"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import {
  Bell,
  LayoutDashboard,
  Users,
  Settings,
  Clock,
  DollarSign,
  Package,
  Wallet,
  ClipboardCheck,
  Briefcase,
  FileText,
  Calendar,
  Monitor,
  Tv,
  Shield,
  MessageSquare,
  BookOpen,
  HelpCircle,
  Headphones,
  PanelLeftClose,
  PanelLeftOpen,
  Gift,
  ChevronDown,
  Swords,
  Trophy,
  Megaphone,
  Send,
  ArrowLeft,
  Zap,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface Club {
  id: string;
  name: string;
  address?: string | null;
}

interface ClubSidebarProps {
  clubId: string;
  club: Club | null;
}

interface ClubSidebarContentProps {
  club: Club | null;
  clubId: string;
  onLinkClick?: () => void;
  isCollapsed?: boolean;
  onToggle?: () => void;
}

interface NavItem {
  href: string;
  label: string;
  icon: ReactNode;
  visible: boolean;
  exact?: boolean;
}

interface NavGroup {
  id: string;
  label?: string;
  collapsible?: boolean;
  items: NavItem[];
}

const SIDEBAR_STORAGE_KEY = "dashadmin:sidebar-collapsed";

export function ClubSidebarContent({
  club,
  clubId,
  onLinkClick,
  isCollapsed = false,
  onToggle,
}: ClubSidebarContentProps) {
  const pathname = usePathname();
  const [modules, setModules] = useState<Record<string, string>>({});
  const [isFullAccess, setIsFullAccess] = useState(false);
  const [subscriptionIsActive, setSubscriptionIsActive] = useState(true);
  const [isInGracePeriod, setIsInGracePeriod] = useState(false);
  const [graceDaysLeft, setGraceDaysLeft] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [userRole, setUserRole] = useState<string | null>(null);

  const isSettingsPath = pathname.startsWith(`/clubs/${clubId}/settings`);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    growth: true,
    settings: isSettingsPath,
  });

  useEffect(() => {
    if (isSettingsPath) {
      setOpenGroups((prev) => (prev.settings ? prev : { ...prev, settings: true }));
    }
  }, [isSettingsPath]);

  useEffect(() => {
    let active = true;
    const fetchMyPermissions = async () => {
      try {
        const res = await fetch(`/api/clubs/${clubId}/my-permissions`);
        const data = await res.json();
        if (res.ok && active) {
          setModules(data.modules || {});
          setIsFullAccess(data.isFullAccess || false);
          setSubscriptionIsActive(data.subscription_is_active !== false);
          setIsInGracePeriod(data.is_in_grace_period === true);
          setGraceDaysLeft(data.grace_days_left ?? null);
          setUserRole(data.user_role || null);
        }
      } catch (error) {
        console.error("Error fetching permissions:", error);
      } finally {
        if (active) setIsLoading(false);
      }
    };
    fetchMyPermissions();
    return () => {
      active = false;
    };
  }, [clubId]);

  const isExpiredForOwnerUi = isFullAccess && !subscriptionIsActive;

  const hasModuleAccess = (moduleKey: string) => {
    if (isFullAccess) return true;
    const level = modules[moduleKey];
    return level === "view" || level === "edit";
  };

  const iconCls = cn("shrink-0", isCollapsed ? "h-[18px] w-[18px]" : "h-4 w-4");

  const isLinkActive = (item: NavItem) => {
    if (item.exact) return pathname === item.href;
    return pathname === item.href || pathname.startsWith(item.href + "/");
  };

  const navGroups: NavGroup[] = [
    {
      id: "primary",
      items: [
        {
          href: `/clubs/${clubId}`,
          label: "Дашборд",
          icon: <LayoutDashboard className={iconCls} />,
          visible: hasModuleAccess("dashboard") || isExpiredForOwnerUi,
          exact: true,
        },
        {
          href: `/clubs/${clubId}/chat`,
          label: "Чат",
          icon: <MessageSquare className={iconCls} />,
          visible: !isExpiredForOwnerUi,
        },
        {
          href: `/clubs/${clubId}/reviews`,
          label: "Центр проверок",
          icon: <ClipboardCheck className={iconCls} />,
          visible: !isExpiredForOwnerUi && hasModuleAccess("reviews"),
        },
      ],
    },
    {
      id: "team",
      label: "Команда и смены",
      items: [
        {
          href: `/clubs/${clubId}/shifts`,
          label: "Смены",
          icon: <Clock className={iconCls} />,
          visible: !isExpiredForOwnerUi && hasModuleAccess("shifts"),
        },
        {
          href: `/clubs/${clubId}/schedule`,
          label: "График работы",
          icon: <Calendar className={iconCls} />,
          visible: !isExpiredForOwnerUi && hasModuleAccess("schedule"),
        },
        {
          href: `/clubs/${clubId}/employees`,
          label: "Сотрудники",
          icon: <Users className={iconCls} />,
          visible: !isExpiredForOwnerUi && hasModuleAccess("employees"),
        },
        {
          href: `/clubs/${clubId}/assignments`,
          label: "Поручения",
          icon: <Briefcase className={iconCls} />,
          visible:
            !isExpiredForOwnerUi &&
            (hasModuleAccess("assignments") || isFullAccess),
        },
      ],
    },
    {
      id: "money",
      label: "Деньги и склад",
      items: [
        {
          href: `/clubs/${clubId}/finance`,
          label: "Финансы",
          icon: <DollarSign className={iconCls} />,
          visible: !isExpiredForOwnerUi && hasModuleAccess("finance"),
        },
        {
          href: `/clubs/${clubId}/salaries`,
          label: "Зарплаты",
          icon: <Wallet className={iconCls} />,
          visible: !isExpiredForOwnerUi && hasModuleAccess("salaries"),
        },
        {
          href: `/clubs/${clubId}/inventory`,
          label: "Склад",
          icon: <Package className={iconCls} />,
          visible: !isExpiredForOwnerUi && hasModuleAccess("inventory"),
        },
      ],
    },
    {
      id: "club",
      label: "Клуб и база",
      items: [
        {
          href: `/clubs/${clubId}/equipment`,
          label: "Оборудование",
          icon: <Monitor className={iconCls} />,
          visible: !isExpiredForOwnerUi && hasModuleAccess("equipment"),
        },
        {
          href: `/clubs/${clubId}/signage`,
          label: "Экраны",
          icon: <Tv className={iconCls} />,
          visible: !isExpiredForOwnerUi && hasModuleAccess("signage"),
        },
        {
          href: `/clubs/${clubId}/kb`,
          label: "База знаний",
          icon: <BookOpen className={iconCls} />,
          visible: !isExpiredForOwnerUi && hasModuleAccess("kb"),
        },
      ],
    },
    {
      id: "growth",
      label: "Маркетинг и акции",
      collapsible: true,
      items: [
        {
          href: `/clubs/${clubId}/promo`,
          label: "Акции",
          icon: <Gift className={iconCls} />,
          visible:
            !isExpiredForOwnerUi && (isFullAccess || userRole === "Управляющий"),
        },
        {
          href: `/clubs/${clubId}/marketing`,
          label: "Маркетинг",
          icon: <Megaphone className={iconCls} />,
          visible:
            !isExpiredForOwnerUi && (isFullAccess || userRole === "Управляющий"),
        },
        {
          href: `/clubs/${clubId}/messenger`,
          label: "Мессенджер",
          icon: <Send className={iconCls} />,
          visible:
            !isExpiredForOwnerUi && (isFullAccess || userRole === "Управляющий"),
        },
        {
          href: `/clubs/${clubId}/tournaments`,
          label: "Турниры",
          icon: <Trophy className={iconCls} />,
          visible:
            !isExpiredForOwnerUi && (isFullAccess || userRole === "Управляющий"),
        },
        {
          href: `/clubs/${clubId}/dashfrag`,
          label: "DashFrag",
          icon: <Swords className={iconCls} />,
          visible:
            !isExpiredForOwnerUi && (isFullAccess || userRole === "Управляющий"),
        },
      ],
    },
    {
      id: "settings",
      label: "Настройки",
      collapsible: true,
      items: [
        {
          href: `/clubs/${clubId}/settings/general`,
          label: "Общие",
          icon: <Settings className={iconCls} />,
          visible: !isExpiredForOwnerUi && hasModuleAccess("settings_general"),
        },
        {
          href: `/clubs/${clubId}/settings/salary`,
          label: "Схемы зарплат",
          icon: <Wallet className={iconCls} />,
          visible: !isExpiredForOwnerUi && hasModuleAccess("settings_salary"),
        },
        {
          href: `/clubs/${clubId}/settings/reports`,
          label: "Отчеты",
          icon: <FileText className={iconCls} />,
          visible: !isExpiredForOwnerUi && hasModuleAccess("settings_reports"),
        },
        {
          href: `/clubs/${clubId}/settings/checklists`,
          label: "Чеклисты",
          icon: <ClipboardCheck className={iconCls} />,
          visible:
            !isExpiredForOwnerUi && hasModuleAccess("settings_checklists"),
        },
        {
          href: `/clubs/${clubId}/settings/notifications`,
          label: "Уведомления",
          icon: <Bell className={iconCls} />,
          visible:
            !isExpiredForOwnerUi &&
            (isFullAccess || hasModuleAccess("settings_general")),
        },
        {
          href: `/clubs/${clubId}/settings/access`,
          label: "Доступ и роли",
          icon: <Shield className={iconCls} />,
          visible: !isExpiredForOwnerUi && isFullAccess,
        },
      ],
    },
  ];

  const toggleGroup = (id: string) => {
    setOpenGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="flex h-full flex-col bg-white overflow-hidden">
      {/* Brand Header + Built-in Collapse Toggle */}
      <div
        className={cn(
          "flex h-14 items-center border-b border-slate-100 shrink-0",
          isCollapsed ? "justify-center px-2" : "justify-between px-3.5",
        )}
      >
        <Link
          href="/dashboard"
          className="flex items-center gap-2 min-w-0"
          onClick={onLinkClick}
          title={isCollapsed ? "DashAdmin — Мои клубы" : undefined}
        >
          <Zap className="h-5 w-5 shrink-0 fill-slate-900 text-slate-900" />
          {!isCollapsed && (
            <span className="font-[family-name:var(--font-brand)] text-[17px] font-bold tracking-[-0.03em] text-slate-900 whitespace-nowrap">
              Dash<span className="text-slate-500 font-semibold">Admin</span>
            </span>
          )}
        </Link>

        {onToggle && !isCollapsed && (
          <button
            type="button"
            onClick={onToggle}
            title="Свернуть меню"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-900 transition-colors"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Expand button in collapsed rail */}
      {onToggle && isCollapsed && (
        <div className="flex justify-center py-2 border-b border-slate-100 shrink-0">
          <button
            type="button"
            onClick={onToggle}
            title="Развернуть меню"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-900 transition-colors"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Club Info (expanded) or Quick Cabinet shortcut (collapsed) */}
      {!isCollapsed ? (
        <div className="border-b border-slate-100 px-3.5 py-3 shrink-0 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="font-semibold text-sm text-slate-900 truncate">
                {club?.name || "Загрузка..."}
              </div>
              {club?.address && (
                <div className="text-[11px] text-slate-400 truncate mt-0.5">
                  {club.address}
                </div>
              )}
            </div>
            <Link
              href="/dashboard"
              onClick={onLinkClick}
              title="Все клубы"
              className="inline-flex shrink-0 items-center gap-1 rounded-lg px-1.5 py-1 text-[11px] font-medium text-slate-400 hover:bg-slate-100 hover:text-slate-900 transition-colors whitespace-nowrap"
            >
              <ArrowLeft className="h-3 w-3" />
              Клубы
            </Link>
          </div>

          {!subscriptionIsActive && (
            <span className="rounded-lg bg-rose-50 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-rose-700 block w-fit">
              Подписка истекла
            </span>
          )}
          {subscriptionIsActive &&
            isInGracePeriod &&
            graceDaysLeft !== null && (
              <span className="rounded-lg bg-amber-50 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-amber-700 block w-fit">
                Льготный период: {graceDaysLeft} дн.
              </span>
            )}

          {userRole && userRole !== "Сотрудник" && (
            <Link
              href={`/employee/clubs/${clubId}`}
              onClick={onLinkClick}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-slate-50 border border-slate-200/80 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 transition-colors whitespace-nowrap"
            >
              <Briefcase className="h-3.5 w-3.5 text-slate-500 shrink-0" />
              Рабочий кабинет
            </Link>
          )}
        </div>
      ) : (
        userRole &&
        userRole !== "Сотрудник" && (
          <div className="flex justify-center py-2 border-b border-slate-100 shrink-0">
            <Link
              href={`/employee/clubs/${clubId}`}
              onClick={onLinkClick}
              title="Рабочий кабинет"
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-50 border border-slate-200/80 text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors"
            >
              <Briefcase className="h-4 w-4" />
            </Link>
          </div>
        )
      )}

      {/* Navigation */}
      <div
        className={cn(
          "flex-1 overflow-y-auto py-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
          isCollapsed ? "px-2 space-y-2" : "px-2.5 space-y-4",
        )}
      >
        {isLoading ? (
          <div className="space-y-2 px-1 animate-pulse">
            {Array.from({ length: 8 }).map((_, i) => (
              <div
                key={i}
                className={cn(
                  "rounded-xl bg-slate-100",
                  isCollapsed ? "h-9 w-9 mx-auto" : "h-8 w-full",
                )}
              />
            ))}
          </div>
        ) : (
          navGroups.map((group) => {
            const visibleItems = group.items.filter((i) => i.visible);
            if (visibleItems.length === 0) return null;

            const isCollapsible = Boolean(group.collapsible && !isCollapsed);
            const isOpen = !isCollapsible || openGroups[group.id] !== false;

            return (
              <div key={group.id}>
                {group.label && !isCollapsed && (
                  isCollapsible ? (
                    <button
                      type="button"
                      onClick={() => toggleGroup(group.id)}
                      className="mb-1 flex w-full items-center justify-between px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 hover:text-slate-600 transition-colors whitespace-nowrap"
                    >
                      <span>{group.label}</span>
                      <ChevronDown
                        className={cn(
                          "h-3 w-3 shrink-0 transition-transform duration-200",
                          !isOpen && "-rotate-90",
                        )}
                      />
                    </button>
                  ) : (
                    <div className="mb-1 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 whitespace-nowrap">
                      {group.label}
                    </div>
                  )
                )}

                {isCollapsed && group.id !== "primary" && (
                  <div className="mx-auto mb-2 h-px w-6 bg-slate-100" />
                )}

                {isOpen && (
                  <nav className={cn(isCollapsed ? "space-y-1" : "space-y-0.5")}>
                    {visibleItems.map((item) => {
                      const active = isLinkActive(item);
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          onClick={onLinkClick}
                          title={isCollapsed ? item.label : undefined}
                          className={cn(
                            "flex items-center rounded-xl transition-colors font-medium text-[13px] whitespace-nowrap",
                            isCollapsed
                              ? "mx-auto h-9 w-9 justify-center"
                              : "gap-2.5 px-2.5 py-2",
                            active
                              ? "bg-slate-900 text-white"
                              : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
                          )}
                        >
                          {item.icon}
                          {!isCollapsed && (
                            <span className="truncate">{item.label}</span>
                          )}
                        </Link>
                      );
                    })}
                  </nav>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Footer */}
      <div className="mt-auto border-t border-slate-100 p-2 shrink-0 space-y-0.5">
        <Link
          href="/help?role=owner"
          onClick={onLinkClick}
          title={isCollapsed ? "Руководство" : undefined}
          className={cn(
            "flex items-center rounded-xl transition-colors font-medium text-[13px] text-slate-500 hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap",
            isCollapsed
              ? "mx-auto h-9 w-9 justify-center"
              : "gap-2.5 px-2.5 py-2",
          )}
        >
          <HelpCircle className={iconCls} />
          {!isCollapsed && "Руководство"}
        </Link>
        <Link
          href="/support"
          onClick={onLinkClick}
          title={isCollapsed ? "Поддержка" : undefined}
          className={cn(
            "flex items-center rounded-xl transition-colors font-medium text-[13px] text-slate-500 hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap",
            isCollapsed
              ? "mx-auto h-9 w-9 justify-center"
              : "gap-2.5 px-2.5 py-2",
          )}
        >
          <Headphones className={iconCls} />
          {!isCollapsed && "Поддержка"}
        </Link>
      </div>
    </div>
  );
}

export function useClubData(clubId: string) {
  const [club, setClub] = useState<Club | null>(null);

  const fetchClub = async () => {
    try {
      const res = await fetch(`/api/clubs/${clubId}`);
      const data = await res.json();
      if (res.ok) {
        setClub(data.club);
      }
    } catch (error) {
      console.error("Error fetching club:", error);
    }
  };

  useEffect(() => {
    fetchClub();
  }, [clubId]);

  return { club };
}

export function ClubSidebar({ clubId, club }: ClubSidebarProps) {
  const data = club ? { club } : useClubData(clubId);
  const [isCollapsed, setIsCollapsed] = useState(false);

  useEffect(() => {
    const saved = window.localStorage.getItem(SIDEBAR_STORAGE_KEY);
    if (saved !== null) {
      setIsCollapsed(saved === "1");
      return;
    }
    const media = window.matchMedia(
      "(min-width: 768px) and (max-width: 1024px)",
    );
    const sync = () => setIsCollapsed(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  const handleToggle = () => {
    setIsCollapsed((prev) => {
      const next = !prev;
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? "1" : "0");
      return next;
    });
  };

  return (
    <aside
      className={cn(
        "border-r border-slate-200 bg-white flex-col hidden md:flex transition-[width] duration-200 ease-out overflow-hidden z-10 shrink-0",
        isCollapsed ? "w-16" : "w-60",
      )}
    >
      <ClubSidebarContent
        club={data.club}
        clubId={clubId}
        isCollapsed={isCollapsed}
        onToggle={handleToggle}
      />
    </aside>
  );
}
