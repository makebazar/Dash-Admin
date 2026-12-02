# DashAdmin — Стандарт дизайна (Кабинет владельца)

Эталонный стиль: **чистый монохромный SaaS на `#FAFAFA`**, акцент на типографике, минимум декоративных иконок, цвет только для смысловых статусов и цифр.

---

## 1. Оболочка и сетка

- **Фон страницы:** `#FAFAFA` (задаётся в `PageShell` и `ClubLayout`).
- **Контейнер:** `max-w-6xl` по умолчанию (`PageShell`).
- **Отступы:** `px-4 pt-5 pb-[calc(2.5rem+env(safe-area-inset-bottom))] sm:px-6 sm:pt-8 md:px-8 md:py-10 lg:py-14`.
- **Адаптация по устройствам:**
  - **Телефон (`< 768px`):** фиксированная минимальная верхняя шапка (`MobileNav`, с `env(safe-area-inset-top)`), **контекстная нижняя панель действий** (`MobileActionBar` — рендерится автоматически внутри `PageHeader`, если переданы `backHref`, `children` или `mobileActions`: кнопка «Назад» + главное действие страницы всегда под большим пальцем без скролла наверх). Тач-таргеты не ниже `40–44px` (`h-11` на мобилке, `h-10` на десктопе), горизонтальный скролл без полосы прокрутки (`no-scrollbar`) у табов и фильтров.
  - **Планшет (`768px–1024px`):** сайдбар `ClubSidebar` по умолчанию свернут в компактную панель `w-20` (с ручным раскрытием), сетки `grid-cols-2`.
  - **Десктоп (`>= 1025px`):** развёрнутый сайдбар `w-64`, сетки `grid-cols-3` / `grid-cols-4` / `grid-cols-5`.

---

## 2. Стандартные компоненты (`@/components/layout/PageShell` и `@/components/ui/*`)

| Элемент | Компонент | Правило |
| --- | --- | --- |
| Страница | `<PageShell>` | Всегда `maxWidth="6xl"` (кроме узких форм `4xl` или канвасов `full`). |
| Шапка + Назад + мобильная панель | `<PageHeader title description backHref backLabel mobileActions>` | `h1`: `text-2xl sm:text-3xl md:text-4xl lg:text-5xl font-bold tracking-tight text-slate-900`. На мобилке автоматически выносит `Назад` и действия в нижнюю фиксированную `MobileActionBar`. |
| Нижняя панель действий | `<MobileActionBar>` | Автоматически рендерится из `PageHeader`, либо используется отдельно на страницах с кастомной шапкой. |
| Метрика (KPI) | `<StatCard label value tone hint description href />` | Белая плоская карточка `rounded-2xl border-slate-200`, мелкий uppercase-лейбл `text-slate-400`, цифра `tabular-nums`. **Без цветных квадратов с иконками.** |
| Табы | `<PillTabs />` или `<Tabs>` (`ui/tabs`) | Белая пилюля `bg-white border-slate-200 p-1 rounded-xl`, активный таб `bg-slate-900 text-white rounded-lg`. **Никаких underline-табов.** |
| Поиск и фильтры | `<FilterBar>` + `<SearchInput>` + `<Select>` | Один компактный белый блок `rounded-2xl border-slate-200 p-3.5 sm:p-4`, без пустых дыр. |
| Статус в строке | `<StatusDot tone>` | Спокойная точка + текст (`• 52 просрочено`). Без капса и кричащих рамок. |
| Бейдж-статус | `<StatusPill tone>` | Мягкая плоская подложка `rounded-lg px-2 py-0.5 text-[11px] font-semibold` (без яркой рамки). |
| Пустой список | `<EmptyState title description action />` | Плоская белая карточка `rounded-2xl border-slate-200`, без пунктирных рамок и огромных иконок. |
| Загрузка | `<PageSkeleton variant="list\|grid\|detail" />` и `<ListRowsSkeleton />` | Вместо пустых спиннеров `<Loader2>` по центру экрана; для серверных страниц подключён общий `clubs/[clubId]/loading.tsx`. |
| Кнопки | `<Button>` (`ui/button`) | `rounded-xl`, `h-11 md:h-10`, основная — чёрная (`default`), вторичная — белая с рамкой (`outline`). |
| Чекбокс | `<Checkbox>` (`ui/checkbox`) | `size-[18px]`, `rounded-[6px]`, плоский `bg-card border-border`, активный `bg-primary text-primary-foreground`, поддержка `checked="indeterminate"` (минус для частичного выбора группы). **Никаких сырых `<input type="checkbox">`.** |
| Карточки/строки | `<Card>` или `rounded-2xl border border-slate-200 bg-white` | Плоские, без `shadow-sm`/`shadow-md`, без `rounded-3xl`. **Правило «1 карточка в глубину»:** списки/группы лежат прямо на `#FAFAFA`, а элементы внутри группы — плоские строки через `divide-y divide-slate-100`, без вложенных рамок. |

---

## 3. Что запрещено

- Цветные квадраты с иконками внутри карточек метрик.
- Градиентные фоны карточек (`bg-linear-to-br from-white to-amber-50`).
- Яркие цветные рамки вокруг «нормальных» карточек (в «Рабочих местах» устройства «в норме» — нейтральные, цветом подсвечиваются только реальные проблемы/просрочка).
- Фиолетовые/индиго кружки счётчиков (`bg-indigo-600`) — вместо них спокойный текст или `bg-slate-100 text-slate-600`.
- «Матрёшки» из контейнеров (карточка внутри карточки внутри карточки) — максимум 1 карточка в глубину, внутри неё строки через `divide-y`.
- Сырые `<input type="checkbox">` — всегда использовать `<Checkbox />` из `@/components/ui/checkbox`.
- Старые underline-табы с `border-b-2` в новых и обновляемых разделах.
