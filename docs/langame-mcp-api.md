# LANGAME MCP API — Справочник возможностей

Документ фиксирует все возможности MCP-сервера **LANGAME** (`/master_api/mcp`), проверенные на живом подключении, технические ограничения и текущее состояние интеграции с **DashAdmin** и **DashChat**.

---

## Протокол и ограничения

- **Протокол:** MCP (JSON-RPC 2.0 over Streamable HTTP), авторизация `Authorization: Bearer <token>`.
- **Режим доступа:** `read_only` — **217 операций чтения**, **0 операций записи** (создавать/редактировать брони, списывать/начислять баланс через этот токен нельзя).
- **Динамическое обнаружение:** имена MCP-инструментов содержат хэш-суффикс (например, `api_guests_search_list_d09d931b66f7`), поэтому клиент сопоставляет их по стабильному маршруту `[GET /...]` из `tools/list`.
- **Rate limit / конкурентность:** сервер допускает последовательные запросы; при параллельных запросах отвечает `Server is busy. Retry after 5 seconds.` — клиент `src/lib/langame-mcp.ts` делает автоматические ретраи с паузой.
- **Лимит размера ответа:** `1 MiB` и только JSON. Бинарные XLSX-эндпоинты (`/file/downloader`, `/management/reports/tariff_purchases/export`) через MCP не отдаются — вместо них используются JSON-таблицы с пагинацией.

---

## Что уже интегрировано в DashAdmin и DashChat

1. **Автосинк маркетинга (2 раза в сутки + кнопка вручную)**
   - Файлы: `src/lib/langame-mcp.ts`, `src/app/api/clubs/[clubId]/marketing/langame-sync/route.ts`, `src/app/api/cron/langame-sync/route.ts`.
   - Тянет гостей (`GET /guests/search/list`), покупки тарифов/пакетов за 90 дней (`GET /management/reports/tariff_purchases`), устройства клуба для маппинга ПК → Зоны (`GET /clients/all_clubs_pc/clubs/{club}/devices`) и сохраняет срез в `marketing_snapshots`.
   - Автоматически наполняет вкладки **Гости**, **Рассылки**, **Сквозная аналитика** и карточки гостей в **Чате**.
2. **Авто-прайс, бар, комбо и игры → База знаний ИИ-агента**
   - Подтягивает `GET /clubs/{club}/info`, `GET /tariffs/type-groups/list`, `GET /products/configuration/club/{club}`, `GET /products/combo/club/{club}`, `GET /games/list` и обновляет только блок `--- [LANGAME AUTO-SYNC START] ---` в DashChat `knowledgeBase` (ручные заметки сохраняются).
3. **Авто-чёрный список**
   - Подтягивает `GET /black_list_phone/list` и добавляет номера в `marketing_excluded_phones` (без удаления ручных исключений).
4. **Живые брони в реальном времени (on-demand, кэш 60 сек)**
   - Эндпоинт: `GET /api/clubs/[clubId]/marketing/langame-bookings?phone=...` (вызывается из `guest-card` и напрямую из **DashChat AI** в момент вопроса гостя о бронях/свободных местах).
   - В **Рассылках** добавлен фильтр **«Без активной брони»** и сегмент **«Не дошли / отмена брони»**.

---

## Полный каталог доступных операций (217)

### 1. Финансы, выручка, касса и фискализация (42)

- `GET /all_operations_log/table` — Получить журнал финансовых операций.
- `GET /analytics/arpu` — Выручка. Средний доход с пользователя за месяц.
- `GET /analytics/avg_balance_up` — Пополнения. Средняя сумма по источникам.
- `GET /analytics/balance_replenishment_avg` — Пополнения. Средняя сумма по способам оплаты.
- `GET /analytics/balance_up` — Пополнения. Доли пополнений по источникам и периодам.
- `GET /analytics/main_report/cashbox_ceo/{workingShiftWeekly}` — Смены и дни. Получить отчёт по кассе управляющего.
- `GET /analytics/main_report/day/current` — Смены и дни. Получить текущий посуточный отчёт.
- `GET /analytics/main_report/day/filter` — Смены и дни. Получить посуточный отчёт с фильтрами.
- `GET /analytics/main_report/formulas` — Смены и дни. Получить формулы расчёта показателей.
- `GET /analytics/main_report/history` — Смены и дни. Получить историю отчётов.
- `GET /analytics/main_report/notifications` — Смены и дни. Получить настройки уведомлений по отчёту.
- `GET /analytics/main_report/working_shift_week/{workingShiftWeekly}` — Смены и дни. Получить отчёт за неделю смен.
- `GET /analytics/profit_refills` — Выручка. Получить доход от пополнений и продаж.
- `GET /analytics/profit/report` — Выручка. Рассчитать выручку центров по списаниям.
- `GET /analytics/today/balances` — Пополнения. Получить пополнения за сегодня.
- `GET /analytics/today/products` — Выручка. Получить покупки товаров за сегодня.
- `GET /cashbox/analytics/list` — Кассовые операции. Получить список файлов журнала.
- `GET /cashbox/analytics/settings` — Кассовые операции. Получить настройки журнала.
- `GET /cashbox_director/beta/context` — Касса управляющего. Получить данные страницы кассы.
- `GET /cashbox_director/param_dir/list` — Касса управляющего. Получить статьи расходов и доходов.
- `GET /cashbox_director/param_dir/types` — Касса управляющего. Получить типы статей.
- `GET /cashbox_director/report` — Касса управляющего. Получить отчёт.
- `GET /fiscal/operation/filter_options` — Фискальные операции. Получить варианты фильтров.
- `GET /fiscal/operation/{id}/table/row/detail` — Фискальные операции. Получить сведения об операции.
- `GET /refunds/log/list` — Лог возвратов чеков.
- `GET /refunds/log/settings` — Начальный период лога возвратов.
- `GET /refunds/requests/samples/list` — Возвраты. Получить образцы заявлений по клубам.
- `GET /reports/bonus_operations_log/list` — Балансы гостей. Получить таблицу бонусных операций.
- `GET /reports/cloud_transactions` — Онлайн-оплаты.
- `GET /reports/food_expense/admins/list` — Продажи и списания. Получить администраторов смен.
- `GET /reports/food_expense/net_sales/list` — Продажи и списания. Получить продажи по себестоимости.
- `GET /reports/food_expense/sales/list` — Продажи и списания. Получить продажи из отчётов смен.
- `GET /reports/food_expense/write_offs/list` — Продажи и списания. Получить отчёт по списаниям.
- `GET /reports/log_balance_by_card/list` — Балансы гостей. Посмотреть пополнения через кабинет.
- `GET /reports/log_balance_by_card/settings` — Балансы гостей. Получить настройки журнала пополнений.
- `GET /reports/working_shift/{workingShift}/archive` — Рабочие смены. Получить архивный отчёт за смену.
- `GET /reports/working_shift/filters` — Рабочие смены. Получить фильтры отчёта по сменам.
- `GET /reports/working_shift/list` — Рабочие смены. Получить список смен администраторов.
- `GET /reports/working_shift_week_beta/page` — Смены и дни. Параметры истории недельных отчётов.
- `GET /reports/working_shift_week/list` — Рабочие смены. Получить недельные отчёты.
- `GET /working_shifts/categories/expenses/list` — Статьи смены. Получить справочник расходов.
- `GET /working_shifts/categories/income/list` — Статьи смены. Получить справочник доходов.

### 2. Сводка клуба, загрузка и посещаемость (22)

- `GET /analytics/dashboard/v1` — Сводка клуба. Получить показатели за период, версия 1.
- `GET /analytics/dashboard/v1/graph` — Сводка клуба. Построить график показателей за период.
- `GET /analytics/dashboard/v1/table` — Сводка клуба. Получить таблицу показателей за период.
- `GET /analytics/frequency_of_visits` — Посещаемость. Узнать частоту посещений гостей.
- `POST /analytics/loading_detailed` — Загрузка клуба. Рассчитать загрузку по ПК и зонам.
- `GET /analytics/loading_detailed/filters` — Загрузка клуба. Получить фильтры детального отчёта.
- `GET /analytics/loading` — Загрузка клуба. Получить графики загрузки клубов.
- `GET /analytics/lost_guests` — Посещаемость. Получить отчёт о потерянных гостях.
- `GET /analytics/lost_guests/graph` — Посещаемость. Получить график потерянных гостей.
- `GET /analytics/lost_guests/list` — Посещаемость. Получить список потерянных гостей.
- `GET /analytics/new_guest_registrations` — Посещаемость. Число регистраций по типам и периодам.
- `GET /analytics/new_guests` — Посещаемость. Получить отчёт о новых гостях.
- `GET /analytics/new_sessions` — Посещаемость. Число новых гостей по дате первой сессии.
- `GET /analytics/reactivated_guests/list` — Посещаемость. Получить список реактивированных гостей.
- `GET /analytics/rolling_retention` — Посещаемость. Доля гостей, вернувшихся в другие месяцы.
- `GET /analytics/sessions_reg_to_sessions_full` — Посещаемость. Доля сессий в месяц регистрации гостя.
- `GET /analytics/sticky_factor` — Посещаемость. Доля месячной аудитории за день.
- `GET /analytics/sticky_factor/clubs` — Посещаемость. Клубы для отчёта о частоте посещений.
- `GET /analytics/uniq_guests` — Посещаемость. Уникальные гости и выручка на гостя.
- `GET /analytics/uniq_session_guests` — Посещаемость. Число уникальных гостей платных сессий.
- `GET /loading_channel/interfaces` — Интерфейсы интернет-канала клуба.
- `GET /loading_channel/traffic` — Текущая загрузка интернет-канала клуба.

### 3. Гости, анкеты, посещения и чёрные списки (34)

- `GET /analytics_mlm_dashboard/list` — Реферальная программа. Получить список участников.
- `GET /analytics_mlm_dashboard/overview` — Реферальная программа. Показатели участия гостей.
- `GET /black_list_phone/form` — Блокировка телефонов. Получить параметры формы.
- `GET /black_list_phone/list` — Блокировка телефонов. Получить список номеров.
- `GET /guest-blacklist/datatable/{blacklistType}` — Блокировка гостей. Получить записи выбранного списка.
- `GET /guests/changes_log/list` — Анкеты. Посмотреть журнал изменений.
- `GET /guests/comments_log/list` — Лог комментариев администраторов в анкетах гостей.
- `GET /guests/logs/balance/list` — Балансы гостей. Получить ручные начисления и списания.
- `GET /guests/logs/food_sale/list` — Продажи и списания. Посмотреть журнал продаж гостям.
- `GET /guests/logs/to_admin/list` — Получить историю привязки гостя к администратору.
- `GET /guests/moderation/list` — Анкеты. Найти анкеты для модерации.
- `GET /guests/notifications/guests` — Рассылки гостям. Найти гостей для выбора получателей.
- `GET /guests/notifications/list` — Рассылки гостям. Посмотреть историю сообщений.
- `GET /guests/notifications/lost-items/{guestsLostItem}/recipients/export` — Рассылки гостям. Адресаты обязательной рассылки в XLSX.
- `GET /guests/notifications/lost-items/{guestsLostItem}` — Рассылки гостям. Обязательное сообщение с получателями.
- `GET /guests/notifications/params` — Рассылки гостям. Получить параметры страницы рассылок.
- `GET /guests/notifications/push/{notification}/recipients/export` — Рассылки гостям. Выгрузить получателей push в XLSX.
- `GET /guests/notifications/push/{notification}` — Рассылки гостям. Получить карточку push-уведомления.
- `GET /guests/orders_history/{lkShopGuestOrder}/info` — Состав заказа гостя.
- `GET /guests/orders_history/list` — История заказов гостей.
- `GET /guests/phone_codes/list` — Регистрация. Последние коды подтверждения телефона.
- `POST /guests/search/first` — Поиск гостей. Найти гостя для открытия анкеты.
- `GET /guests/search/list` — Поиск гостей. Получить таблицу результатов поиска.
- `GET /guests/search/params` — Поиск гостей. Получить параметры страницы поиска.
- `GET /guests/search/{guest}/purchases/list` — Покупки тарифов гостя.
- `GET /guests/search/{guest}/transactions/list` — Проведённые ненулевые операции гостя.
- `GET /guests/temp_log` — Лог временных гостевых аккаунтов.
- `GET /guests/visits_history/filters` — Посещения. Получить фильтры истории посещений.
- `GET /guests/visits_history/list` — Посещения. Получить историю по компьютерам.
- `GET /guests/visits/list` — Посещения. Получить список готовых отчётов.
- `GET /guests/visits/settings` — Посещения. Получить настройки отчёта.
- `GET /guest-blacklist/log/list` — Блокировка гостей. Посмотреть журнал изменений.
- `GET /reports/loyality_report/list` — Лояльность. Получить список готовых отчётов.
- `GET /reports/loyality_report/settings` — Лояльность. Получить доступность и периоды отчёта.

### 4. Бронирования (8)

- `GET /analytics/reservation_lead_time` — Время от создания брони до её начала.
- `GET /analytics/rezerv_type_percent` — Процент посещений по типу брони.
- `GET /booking/analytics/filters` — Журнал бронирований. Получить варианты фильтров.
- `GET /booking/analytics/list` — Журнал бронирований. Получить список броней гостей.
- `GET /booking/analytics/{reservation}/logs` — Журнал бронирований. Посмотреть события одной брони.
- `GET /booking/calc/form` — Калькулятор брони. Получить параметры формы.
- `GET /booking/calc/view` — Калькулятор брони. Посмотреть результат расчёта.
- `GET /booking/history` — Получить историю бронирований.

### 5. Тарифы, пакеты и сеансы (20)

- `GET /analytics/average_session_duration` — Сеансы. Средняя продолжительность сеанса.
- `GET /analytics/average_session_duration_by_type` — Сеансы. Средняя длительность сеанса по способу посадки.
- `GET /analytics/average_session_duration_visit` — Сеансы. Средняя продолжительность посещения.
- `GET /analytics/change_pwd_before_session` — Сеансы. Доля гостей, сменивших пароль перед сеансом.
- `GET /analytics/qr_auth` — Сеансы. Доля QR-входов в завершённых пакетных сеансах.
- `GET /analytics/sessions_sum` — Сеансы. Посчитать сеансы за период.
- `GET /management/reports/analytics_packet_used/options` — Использование пакетов. Пакеты для легенды графика.
- `GET /management/reports/analytics_packet_used` — Использование пакетов. Получить данные графика (GET).
- `GET /management/reports/tariff_purchases/export` — Покупки пакетов. Скачать покупки в XLSX.
- `GET /management/reports/tariff_purchases/options` — Покупки пакетов. Получить клубы для фильтра.
- `GET /management/reports/tariff_purchases` — Покупки пакетов. Получить отчёт о покупках (GET).
- `GET /tariffs/{tariffType}/basic-options` — Опции базового тарифа.
- `GET /tariffs/calendar` — Календарь тарифов. Получить календарь типов дней.
- `GET /tariffs/day-groups/list` — Календарь тарифов. Получить типы дней.
- `GET /tariffs/purchase_history` — История покупок тарифов, пакетов и абонементов.
- `GET /tariffs/time-periods/{tariffTimePeriod}` — Ценовые периоды. Получить параметры периода.
- `GET /tariffs/time-periods` — Ценовые периоды. Получить список периодов.
- `GET /tariffs/type-groups/guest-groups` — Группы тарифов. Получить группы гостей для формы.
- `GET /tariffs/type-groups/list` — Группы тарифов. Получить список тарифных групп.
- `GET /tariffs/type-groups/{tariffType}/names` — Группы тарифов. Получить переводы названия тарифа.

### 6. Магазин, бар, склад, комбо и вендинг (16)

- `GET /external_products/providers_integrations` — Список имеющихся интеграций провайдеров.
- `GET /products/adjust` — Журнал корректировок товара.
- `GET /products/all_get` — Все товары и услуги.
- `GET /products/auto_order/requisites` — Автозаказы. Получение реквизитов.
- `GET /products/combo/club/{club}` — Комбо-наборы. Получить записи для клуба.
- `GET /products/combo/{combo}` — Комбо-наборы. Данные по указанному комбо.
- `GET /products/configuration/club/{club}` — Товары клуба. Получить настройки активных товаров.
- `GET /products/configuration/club/{club}/list` — Товары клуба. Получить таблицу настроек товаров.
- `GET /products/list` — Каталог товаров и услуг (таблица).
- `GET /products/restock` — Оприходование. Получить список заказов и поступлений.
- `GET /products/restock/get/{productsRestockId}` — Оприходование. Получить поступление.
- `GET /products/sales_by_stock_price/filters` — Опции фильтров продаж по себестоимости.
- `GET /products/sales_by_stock_price` — Продажи по себестоимости.
- `GET /products/stock_logs` — Остатки. Посмотреть движение товаров за период.
- `GET /products/vending` — Вендинг. Посмотреть историю заполнений.
- `GET /products/vending/{vending}/transactions` — Вендинг. Получить транзакции по заполнению.

### 7. Клубы, ПК, оборудование, игры и процессы (36)

- `GET /clients/all_clubs_pc/clubs/{club}/devices` — Карточки устройств выбранного клуба.
- `GET /club_schema_admin/{club}` — Схема клуба. Получить схему для администратора.
- `GET /club_schema/{club}/devices` — Схема клуба. Получить устройства для палитры схемы.
- `GET /club_schema/{club}` — Схема клуба. Получить схему для гостей.
- `GET /club_schema/map_club` — Схема клуба. Получить параметры доступа к MapClub.
- `GET /club_schema/params` — Схема клуба. Получить параметры генератора карт.
- `GET /clubs/active` — Получение списка активных клуб.
- `GET /computers_rent/computers/list` — Аренда ПК. Получить список компьютеров.
- `GET /computers_rent/params` — Аренда ПК. Получить параметры форм.
- `GET /computers_rent/prices/list` — Аренда ПК. Получить список цен.
- `GET /game-accounts/datatable` — Аккаунты игр. Получить таблицу игровых аккаунтов.
- `GET /game-accounts/lack_of_accounts/list` — Аккаунты игр. Посмотреть журнал нехватки аккаунтов.
- `GET /game-accounts/launchers_accounts_unbound/list` — Аккаунты лаунчеров. Найти непривязанные аккаунты.
- `GET /game-accounts/logs_game_acc_request/list` — Аккаунты игр. Получить журнал использования аккаунтов.
- `GET /games/list` — Каталог игр.
- `GET /hosts_overrides/form` — Подмены hosts. Получить параметры формы.
- `GET /hosts_overrides/list` — Подмены hosts. Получить список подмен.
- `GET /launcher-accounts/list` — Аккаунты лаунчеров. Получить краткий список аккаунтов.
- `GET /launcher-accounts/table` — Аккаунты лаунчеров. Получить таблицу аккаунтов.
- `GET /logs/remote_access_log/list` — Лог удаленного доступа к ПК.
- `GET /logs/remote_access_log/pc_options` — Опции фильтра pc_uuid: ПК/ТВ активных клубов.
- `GET /clubs/{club}/info` — Получить сводную информацию о клубе.
- `GET /clubs/{club}/logs` — Журнал событий клуба.
- `GET /game-accounts/list` — Аккаунты игр. Получить аккаунты с лаунчерами.
- `GET /pc/conf_change/filters` — Получить фильтры журнала изменений конфигурации ПК.
- `GET /pc/conf_change/list` — Получить историю изменений конфигурации компьютеров.
- `GET /processes/monitor/list` — Процессы, обнаруженные на ПК клубов.
- `GET /processes/monitor/pc-options` — ПК для фильтра мониторинга процессов.
- `GET /reports/device_history/config` — Конфигурация фильтров лога устройств.
- `GET /reports/device_history/list` — История устройств из доступных сотруднику отчётов.
- `GET /scanner/{view}` — Получить данные сканера клубов.
- `GET /service_stop_analytic/list` — Лог ручной остановки службы.
- `GET /session_games_chart` — Игры в сеансах. Доли времени процессов за период.
- `GET /session_games_chart/filters` — Игры в сеансах. Получить фильтры графика.
- `GET /session_games_chart/ignored` — Игры в сеансах. Получить исключённые процессы.
- `GET /session_games_chart/processes` — Игры в сеансах. Процессы гостей и их типы за период.

### 8. Администраторы, права, логи и тикеты (23)

- `GET /admin/{admin}/details` — Учётные записи. Получить карточку для редактирования.
- `GET /admin/identity_documents` — Документы сотрудника. Получить типы документов.
- `GET /admin/list` — Учётные записи. Получить список администраторов.
- `GET /admin/roles` — Роли администраторов.
- `GET /admin/{admin}/sessions/list` — Сеансы администратора. Получить список сеансов.
- `GET /admin/table` — Учётные записи. Получить таблицу администраторов.
- `GET /admin/{admin}/working_shifts/list` — Список смен администратора.
- `GET /document/admin/{type}` — Получение содержимого документа.
- `GET /logs/filters` — Варианты фильтров логов за период.
- `GET /logs/list` — Логи действий администраторов.
- `GET /management/bad_words` — Контроль чтения отчетов.
- `GET /management/guests_log_report_problems` — Журнал сообщений гостей о проблемах.
- `GET /lgb-permissions/form_options` — LANGame Business. Получить варианты для настройки прав.
- `GET /management/reports/guests_log_balance` — Балансы гостей. Получить журнал ручных операций (GET).
- `GET /management/mcp/state` — Получение настроек MCP.
- `GET /reports/alert4admins/list` — Лог оповещений администраторам.
- `GET /tickets/control/filters` — Управление тикетами. Получить настройки и фильтры.
- `GET /tickets/control/{ticket}` — Управление тикетами. Получить карточку обращения.
- `GET /tickets/control/list` — Управление тикетами. Получить список обращений.
- `GET /tickets/priorities/list` — Приоритеты. Получить список приоритетов.
- `GET /tickets/rights` — Роли, которым разрешено закрывать тикет.
- `GET /tickets/types/list` — Типы обращений. Получить список типов.
- `GET /tickets/types/responsible-options` — Типы обращений. Получить доступных ответственных.

### 9. Маркетинг, рассылки, уведомления и прочее (16)

- `GET /advertising/{channel}` — Цели (вкладки) и рекламные материалы канала.
- `GET /analytics/yandex_metrika/report/graph` — Возвращает точки графика с группировкой по дню, неделе или месяцу.
- `GET /config_email_steam_guard/list` — Steam Guard. Получить параметры почты.
- `GET /config_email/list` — Электронная почта. Получить настройки отправки писем.
- `GET /config/get/{name}` — Получить значение настройки по её коду.
- `GET /domain-promocodes/log/list` — Лог активаций глобальных промокодов.
- `GET /file/downloader` — Скачать файл по пути.
- `GET /management/reports/call_services_analytics/options` — Звонки. Получить провайдеров для фильтра.
- `GET /management/reports/call_services_analytics` — Звонки. Получить отчёт по звонкам (GET).
- `GET /notifications/send_log/filters` — Доставка. Получить фильтры журнала отправки.
- `GET /notifications/send_log/list` — Доставка. Посмотреть журнал отправки уведомлений.
- `GET /notifier/settings/errors` — Правила доставки. Посмотреть ошибки маршрутизации.
- `GET /notifier/settings/matrix` — Правила доставки. Посмотреть настройки маршрутизации.
- `GET /sound_notifs` — Звуковые оповещения. Получить список оповещений.
- `GET /telegram/param` — Получить параметры Telegram.
- `GET /utm_links/options` — Привязанные клубы и форматы размещения для генератора UTM-ссылок.
