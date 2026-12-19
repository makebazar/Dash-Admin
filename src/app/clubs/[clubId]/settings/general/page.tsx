"use client"

import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Loader2, Save, Globe, Building, MapPin, Sun, Moon, Plus, Trash2, Link2, Sparkles } from "lucide-react"
import { PageHeader, PageShell, PageSkeleton } from "@/components/layout/PageShell"
import { LangameSettingsSection } from "../../marketing/_components/LangameSettingsSection"

// Common Russian timezones
const TIMEZONES = [
    { value: 'Europe/Kaliningrad', label: 'Калининград (UTC+2)' },
    { value: 'Europe/Moscow', label: 'Москва (UTC+3)' },
    { value: 'Europe/Samara', label: 'Самара (UTC+4)' },
    { value: 'Asia/Yekaterinburg', label: 'Екатеринбург (UTC+5)' },
    { value: 'Asia/Omsk', label: 'Омск (UTC+6)' },
    { value: 'Asia/Krasnoyarsk', label: 'Красноярск (UTC+7)' },
    { value: 'Asia/Irkutsk', label: 'Иркутск (UTC+8)' },
    { value: 'Asia/Yakutsk', label: 'Якутск (UTC+9)' },
    { value: 'Asia/Vladivostok', label: 'Владивосток (UTC+10)' },
    { value: 'Asia/Magadan', label: 'Магадан (UTC+11)' },
    { value: 'Asia/Kamchatka', label: 'Камчатка (UTC+12)' },
]

// Hours for selection
const HOURS = Array.from({ length: 24 }, (_, i) => i)

interface ClubSettings {
    id: number
    name: string
    address: string
    city?: string | null
    timezone: string
    day_start_hour: number
    night_start_hour: number
}

export default function GeneralSettingsPage({ params }: { params: Promise<{ clubId: string }> }) {
    const [clubId, setClubId] = useState('')
    const [settings, setSettings] = useState<ClubSettings | null>(null)
    const [isLoading, setIsLoading] = useState(true)
    const [isSaving, setIsSaving] = useState(false)

    // Form state
    const [name, setName] = useState('')
    const [address, setAddress] = useState('')
    const [city, setCity] = useState('')
    const [timezone, setTimezone] = useState('Europe/Moscow')
    const [dayStartHour, setDayStartHour] = useState(8)
    const [nightStartHour, setNightStartHour] = useState(20)
    const [gracePeriod, setGracePeriod] = useState(5)
    const [thresholds, setThresholds] = useState<{ minutes: number; penalty: number }[]>([])
    const [dashlockIntegrationEnabled, setDashlockIntegrationEnabled] = useState(false)
    const [dashlockApiKey, setDashlockApiKey] = useState('')

    // SmartShell Integration state
    const [smartshellIntegrationEnabled, setSmartshellIntegrationEnabled] = useState(false)
    const [smartshellApiKey, setSmartshellApiKey] = useState('')
    const [smartshellLogin, setSmartshellLogin] = useState('')
    const [smartshellPassword, setSmartshellPassword] = useState('')
    const [smartshellCompanyId, setSmartshellCompanyId] = useState<number | null>(null)
    const [smartshellClubsList, setSmartshellClubsList] = useState<any[]>([])
    const [isTestingSmartshell, setIsTestingSmartshell] = useState(false)
    const [smartshellTestResult, setSmartshellTestResult] = useState<{ success: boolean; message: string } | null>(null)

    // Polza.ai LLM Integration state
    const [polzaKeyMask, setPolzaKeyMask] = useState<string | null>(null)
    const [polzaKeyInput, setPolzaKeyInput] = useState('')
    const [isSavingPolza, setIsSavingPolza] = useState(false)
    const [isTestingPolza, setIsTestingPolza] = useState(false)
    const [polzaStatus, setPolzaStatus] = useState<{ ok: boolean; message: string } | null>(null)

    const generateApiKey = () => {
        const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
        let result = 'da_';
        for (let i = 0; i < 32; i++) {
            result += chars.charAt(Math.floor(Math.random() * chars.length));
        }
        setDashlockApiKey(result);
    }

    useEffect(() => {
        params.then(p => {
            setClubId(p.clubId)
            fetchSettings(p.clubId)
            fetchPolzaKey(p.clubId)
        })
    }, [params])

    const fetchPolzaKey = async (id: string) => {
        try {
            const res = await fetch(`/api/clubs/${id}/studio/brand`)
            if (res.ok) {
                const data = await res.json()
                setPolzaKeyMask(data.keyMask || null)
            }
        } catch (error) {
            console.error('Error fetching Polza key:', error)
        }
    }

    const handleSavePolzaKey = async (value: string) => {
        setIsSavingPolza(true)
        setPolzaStatus(null)
        try {
            const res = await fetch(`/api/clubs/${clubId}/studio/brand`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ polzaKey: value }),
            })
            const data = await res.json()
            if (!res.ok) {
                throw new Error(data?.error || 'Не удалось сохранить ключ')
            }
            setPolzaKeyMask(data.keyMask || null)
            setPolzaKeyInput('')
            setPolzaStatus({
                ok: true,
                message: value.trim() ? 'Ключ Polza.ai сохранён' : 'Ключ Polza.ai удалён',
            })
        } catch (error: any) {
            setPolzaStatus({ ok: false, message: error?.message || 'Ошибка сохранения ключа' })
        } finally {
            setIsSavingPolza(false)
        }
    }

    const handleTestPolzaKey = async () => {
        setIsTestingPolza(true)
        setPolzaStatus(null)
        try {
            const res = await fetch(`/api/clubs/${clubId}/studio/brand`, { method: 'POST' })
            const data = await res.json()
            setPolzaStatus({
                ok: Boolean(res.ok && data.ok),
                message: res.ok && data.ok ? 'Соединение с Polza.ai работает' : data?.error || 'Ошибка проверки ключа',
            })
        } catch (error: any) {
            setPolzaStatus({ ok: false, message: error?.message || 'Ошибка соединения с Polza.ai' })
        } finally {
            setIsTestingPolza(false)
        }
    }

    const fetchSettings = async (id: string) => {
        try {
            const res = await fetch(`/api/clubs/${id}/settings`)
            const data = await res.json()
            if (res.ok && data.club) {
                setSettings(data.club)
                setName(data.club.name || '')
                setAddress(data.club.address || '')
                setCity(data.club.city || '')
                setTimezone(data.club.timezone || 'Europe/Moscow')
                setDayStartHour(data.club.day_start_hour ?? 8)
                setNightStartHour(data.club.night_start_hour ?? 20)
                const latSettings = data.club.lateness_settings || {}
                setGracePeriod(latSettings.grace_period ?? 5)
                setThresholds(latSettings.thresholds || [])
                const invSettings = data.club.inventory_settings || {}
                setDashlockIntegrationEnabled(invSettings.dashlock_integration_enabled ?? false)
                setDashlockApiKey(invSettings.api_key || '')
                setSmartshellIntegrationEnabled(invSettings.smartshell_integration_enabled ?? false)
                setSmartshellApiKey(invSettings.smartshell_api_key || '')
                setSmartshellLogin(invSettings.smartshell_login || '')
                setSmartshellPassword(invSettings.smartshell_password || '')
                setSmartshellCompanyId(invSettings.smartshell_company_id ? Number(invSettings.smartshell_company_id) : null)
            }
        } catch (error) {
            console.error('Error:', error)
        } finally {
            setIsLoading(false)
        }
    }

    const handleTestSmartshell = async () => {
        if (!smartshellApiKey && !(smartshellLogin && smartshellPassword)) {
            setSmartshellTestResult({ success: false, message: 'Укажите логин и пароль сотрудника или API ключ SmartShell' })
            return
        }
        setIsTestingSmartshell(true)
        setSmartshellTestResult(null)
        try {
            const res = await fetch(`/api/clubs/${clubId}/integrations/smartshell/test`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    api_key: smartshellApiKey,
                    login: smartshellLogin,
                    password: smartshellPassword,
                    company_id: smartshellCompanyId
                })
            })
            const data = await res.json()
            if (res.ok) {
                setSmartshellTestResult({ success: true, message: data.message || 'Подключение успешно!' })
                if (data.clubs && Array.isArray(data.clubs)) {
                    setSmartshellClubsList(data.clubs)
                }
            } else {
                setSmartshellTestResult({ success: false, message: data.error || 'Ошибка подключения' })
            }
        } catch (e: any) {
            setSmartshellTestResult({ success: false, message: e.message || 'Сетевая ошибка' })
        } finally {
            setIsTestingSmartshell(false)
        }
    }

    const handleSave = async () => {
        setIsSaving(true)
        try {
            const res = await fetch(`/api/clubs/${clubId}/settings`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    name,
                    address,
                    city: city.trim(),
                    timezone,
                    day_start_hour: dayStartHour,
                    night_start_hour: nightStartHour,
                    lateness_settings: {
                        grace_period: gracePeriod,
                        thresholds: thresholds
                    },
                    inventory_settings: {
                        ...(settings as any)?.inventory_settings,
                        dashlock_integration_enabled: dashlockIntegrationEnabled,
                        api_key: dashlockApiKey,
                        smartshell_integration_enabled: smartshellIntegrationEnabled,
                        smartshell_api_key: smartshellApiKey,
                        smartshell_login: smartshellLogin,
                        smartshell_password: smartshellPassword,
                        smartshell_company_id: smartshellCompanyId ? Number(smartshellCompanyId) : null,
                    }
                })
            })

            if (res.ok) {
                const data = await res.json()
                setSettings(data.club)
                alert('Настройки сохранены!')
            } else {
                const data = await res.json()
                alert(data.error || 'Ошибка сохранения')
            }
        } catch (error) {
            console.error('Error:', error)
            alert('Ошибка сохранения')
        } finally {
            setIsSaving(false)
        }
    }

    const formatHour = (hour: number) => `${hour.toString().padStart(2, '0')}:00`

    if (isLoading) {
        return <PageSkeleton variant="detail" />
    }

    return (
        <PageShell maxWidth="6xl">
            <PageHeader
                title="Общие настройки"
                description="Основная информация о клубе, смены и интеграции"
            >
                <Button
                    onClick={handleSave}
                    disabled={isSaving}
                    className="h-10 rounded-xl px-5 bg-slate-900 text-white hover:bg-slate-800 font-medium"
                >
                    {isSaving ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                        <Save className="mr-2 h-4 w-4" />
                    )}
                    Сохранить настройки
                </Button>
            </PageHeader>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Club Info Card */}
                <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6">
                    <div className="mb-5">
                        <h3 className="flex items-center gap-2 text-lg font-bold text-slate-900">
                            <Building className="h-4 w-4 text-slate-500" />
                            Информация о клубе
                        </h3>
                        <p className="text-sm text-slate-500 mt-1">Название и адрес вашего заведения</p>
                    </div>
                    <div className="space-y-4">
                        <div className="space-y-2">
                            <Label htmlFor="name">Название клуба</Label>
                            <Input
                                id="name"
                                className="h-11 rounded-xl"
                                value={name}
                                onChange={e => setName(e.target.value)}
                                placeholder="Например: Игровой клуб Центр"
                            />
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label htmlFor="city">Город</Label>
                                <Input
                                    id="city"
                                    className="h-11 rounded-xl"
                                    value={city}
                                    onChange={e => setCity(e.target.value)}
                                    placeholder="Например: Москва"
                                />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="address">Адрес</Label>
                                <div className="relative">
                                    <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                                    <Input
                                        id="address"
                                        className="h-11 rounded-xl pl-10"
                                        value={address}
                                        onChange={e => setAddress(e.target.value)}
                                        placeholder="ул. Пушкина, д. 10"
                                    />
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Timezone Card */}
                <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6">
                    <div className="mb-5">
                        <h3 className="flex items-center gap-2 text-lg font-bold text-slate-900">
                            <Globe className="h-4 w-4 text-slate-500" />
                            Часовой пояс
                        </h3>
                        <p className="text-sm text-slate-500 mt-1">Все время в отчетах будет отображаться в выбранном часовом поясе</p>
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="timezone">Часовой пояс клуба</Label>
                        <Select value={timezone} onValueChange={setTimezone}>
                            <SelectTrigger id="timezone" className="h-11 w-full rounded-xl border-slate-200 bg-white text-sm text-slate-900 hover:bg-slate-50 focus:ring-slate-900">
                                <SelectValue placeholder="Выберите часовой пояс" />
                            </SelectTrigger>
                            <SelectContent className="max-h-75 rounded-xl border-slate-200">
                                {TIMEZONES.map(tz => (
                                    <SelectItem key={tz.value} value={tz.value} className="rounded-lg">
                                        {tz.label}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                        <p className="text-xs text-muted-foreground mt-2">
                            Текущее время в этом часовом поясе:{' '}
                            <span className="font-mono font-medium">
                                {new Date().toLocaleTimeString('ru-RU', { timeZone: timezone, hour: '2-digit', minute: '2-digit' })}
                            </span>
                        </p>
                    </div>
                </div>

                {/* Shift Hours Card */}
                <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6">
                    <div className="mb-5">
                        <h3 className="flex items-center gap-2 text-lg font-bold text-slate-900">
                            <Sun className="h-4 w-4 text-orange-500" />
                            Дневные и ночные смены
                        </h3>
                        <p className="text-sm text-slate-500 mt-1">Настройте границы для автоматического определения типа смены</p>
                    </div>
                    <div className="space-y-5">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label className="flex items-center gap-2 text-slate-700">
                                    <Sun className="h-4 w-4 text-orange-500" />
                                    Начало дневной смены
                                </Label>
                                <Select value={dayStartHour.toString()} onValueChange={(val) => setDayStartHour(parseInt(val))}>
                                    <SelectTrigger className="h-11 w-full rounded-xl border-slate-200 bg-white text-sm text-slate-900 hover:bg-slate-50 focus:ring-slate-900">
                                        <SelectValue placeholder="Время" />
                                    </SelectTrigger>
                                    <SelectContent className="max-h-75 rounded-xl border-slate-200">
                                        {HOURS.map(h => (
                                            <SelectItem key={h} value={h.toString()} className="rounded-lg">
                                                {formatHour(h)}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-2">
                                <Label className="flex items-center gap-2 text-slate-700">
                                    <Moon className="h-4 w-4 text-blue-500" />
                                    Начало ночной смены
                                </Label>
                                <Select value={nightStartHour.toString()} onValueChange={(val) => setNightStartHour(parseInt(val))}>
                                    <SelectTrigger className="h-11 w-full rounded-xl border-slate-200 bg-white text-sm text-slate-900 hover:bg-slate-50 focus:ring-slate-900">
                                        <SelectValue placeholder="Время" />
                                    </SelectTrigger>
                                    <SelectContent className="max-h-75 rounded-xl border-slate-200">
                                        {HOURS.map(h => (
                                            <SelectItem key={h} value={h.toString()} className="rounded-lg">
                                                {formatHour(h)}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>
                        <div className="bg-slate-50/70 rounded-xl p-4 text-sm border border-slate-200">
                            <p className="text-slate-600">
                                <span className="font-bold text-slate-900">Пример:</span> При настройках выше
                            </p>
                            <ul className="mt-2.5 space-y-1.5 text-slate-600">
                                <li className="flex items-center gap-2">
                                    <Sun className="h-3.5 w-3.5 text-orange-500" />
                                    Дневная смена: с {formatHour(dayStartHour)} до {formatHour(nightStartHour)}
                                </li>
                                <li className="flex items-center gap-2">
                                    <Moon className="h-3.5 w-3.5 text-blue-500" />
                                    Ночная смена: с {formatHour(nightStartHour)} до {formatHour(dayStartHour)}
                                </li>
                            </ul>
                        </div>
                    </div>
                </div>

                {/* Lateness settings */}
                <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6">
                    <div className="mb-5">
                        <h3 className="text-lg font-bold text-slate-900">
                            Дисциплина и опоздания
                        </h3>
                        <p className="text-sm text-slate-500 mt-1">Настройте правила контроля опозданий сотрудников</p>
                    </div>
                    <div className="space-y-4">
                        <div className="space-y-2">
                            <Label htmlFor="gracePeriod">Допустимое опоздание (минут)</Label>
                            <Input
                                id="gracePeriod"
                                type="number"
                                className="h-11 rounded-xl"
                                value={gracePeriod}
                                onChange={e => setGracePeriod(parseInt(e.target.value) || 0)}
                                placeholder="5"
                            />
                            <p className="text-xs text-muted-foreground">Сотрудники, опоздавшие на это время или меньше, не будут считаться опоздавшими.</p>
                        </div>

                        <div className="space-y-3 pt-4 border-t border-slate-100">
                            <div className="flex items-center justify-between gap-2">
                                <Label>Пороги штрафов за опоздание</Label>
                                <Button 
                                    type="button" 
                                    variant="outline" 
                                    size="sm" 
                                    className="rounded-xl flex items-center gap-1 border-slate-200"
                                    onClick={() => setThresholds([...thresholds, { minutes: 15, penalty: 100 }])}
                                >
                                    <Plus className="h-3.5 w-3.5" />
                                    Добавить порог
                                </Button>
                            </div>
                            
                            {thresholds.length === 0 ? (
                                <div className="text-sm text-slate-400 text-center py-4 bg-slate-50/70 rounded-xl border border-slate-200">
                                    Пороги штрафов не заданы. Вы можете добавить их для автоматического расчета.
                                </div>
                            ) : (
                                <div className="space-y-2.5">
                                    {thresholds.map((t, idx) => (
                                        <div key={idx} className="flex flex-col sm:flex-row sm:items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/40 p-2.5 sm:border-0 sm:bg-transparent sm:p-0">
                                            <div className="flex-1 flex items-center gap-2">
                                                <span className="text-xs text-slate-500 whitespace-nowrap">Опоздание от</span>
                                                <Input
                                                    type="number"
                                                    className="h-10 rounded-xl bg-white"
                                                    value={t.minutes}
                                                    onChange={e => {
                                                        const newT = [...thresholds];
                                                        newT[idx].minutes = parseInt(e.target.value) || 0;
                                                        setThresholds(newT);
                                                    }}
                                                />
                                                <span className="text-xs text-slate-500">мин</span>
                                            </div>
                                            <div className="flex items-center gap-2 flex-1">
                                                <span className="text-xs text-slate-500 whitespace-nowrap">Штраф</span>
                                                <Input
                                                    type="number"
                                                    className="h-10 rounded-xl bg-white"
                                                    value={t.penalty}
                                                    onChange={e => {
                                                        const newT = [...thresholds];
                                                        newT[idx].penalty = parseInt(e.target.value) || 0;
                                                        setThresholds(newT);
                                                    }}
                                                />
                                                <span className="text-xs text-slate-500">₽</span>
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="sm"
                                                    className="text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-xl h-10 w-10 p-0 shrink-0 ml-auto"
                                                    onClick={() => {
                                                        setThresholds(thresholds.filter((_, i) => i !== idx));
                                                    }}
                                                >
                                                    <Trash2 className="h-4 w-4" />
                                                </Button>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                </div>

                {/* SmartShell Integration Card */}
                <div className="lg:col-span-2 bg-white rounded-2xl p-5 sm:p-6 border border-slate-200 space-y-5">
                    <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
                        <div>
                            <h3 className="flex items-center gap-2 text-lg font-bold text-slate-900">
                                <Link2 className="h-4 w-4 text-slate-500" />
                                Интеграция со SmartShell API
                            </h3>
                            <p className="text-sm text-slate-500 mt-1">
                                Синхронизация рабочих смен и данных сотрудников из SmartShell
                            </p>
                        </div>
                        <label className="relative inline-flex items-center cursor-pointer shrink-0">
                            <input
                                type="checkbox"
                                className="sr-only peer"
                                checked={smartshellIntegrationEnabled}
                                onChange={(e) => setSmartshellIntegrationEnabled(e.target.checked)}
                            />
                            <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-slate-900"></div>
                        </label>
                    </div>

                    {smartshellIntegrationEnabled && (
                        <div className="space-y-4">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className="space-y-2">
                                    <Label htmlFor="smartshellLogin">Логин / Телефон сотрудника SmartShell</Label>
                                    <Input
                                        id="smartshellLogin"
                                        type="text"
                                        className="h-11 rounded-xl"
                                        value={smartshellLogin}
                                        onChange={(e) => setSmartshellLogin(e.target.value)}
                                        placeholder="79963058814"
                                    />
                                    <p className="text-xs text-slate-400">Номер телефона администратора клуба</p>
                                </div>

                                <div className="space-y-2">
                                    <Label htmlFor="smartshellPassword">Пароль сотрудника SmartShell</Label>
                                    <Input
                                        id="smartshellPassword"
                                        type="password"
                                        className="h-11 rounded-xl"
                                        value={smartshellPassword}
                                        onChange={(e) => setSmartshellPassword(e.target.value)}
                                        placeholder="••••••••"
                                    />
                                    <p className="text-xs text-slate-400">Используется для авторизации и подтверждения закрытия смен</p>
                                </div>
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="smartshellCompanyId">ID Клуба SmartShell (Company ID)</Label>
                                <div className="flex flex-col sm:flex-row gap-2">
                                    {smartshellClubsList.length > 0 ? (
                                        <Select
                                            value={smartshellCompanyId ? String(smartshellCompanyId) : ''}
                                            onValueChange={(val) => setSmartshellCompanyId(Number(val))}
                                        >
                                            <SelectTrigger className="h-11 rounded-xl flex-1">
                                                <SelectValue placeholder="Выберите клуб из списка" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {smartshellClubsList.map((c) => (
                                                    <SelectItem key={c.id} value={String(c.id)}>
                                                        {c.city} — {c.address} (ID: {c.id})
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    ) : (
                                        <Input
                                            id="smartshellCompanyId"
                                            type="number"
                                            className="h-11 rounded-xl flex-1"
                                            value={smartshellCompanyId ?? ''}
                                            onChange={(e) => setSmartshellCompanyId(e.target.value ? Number(e.target.value) : null)}
                                            placeholder="10436"
                                        />
                                    )}
                                    <Button
                                        type="button"
                                        variant="outline"
                                        onClick={handleTestSmartshell}
                                        disabled={isTestingSmartshell}
                                        className="h-11 rounded-xl px-4 border-slate-200 hover:bg-slate-50 shrink-0"
                                    >
                                        {isTestingSmartshell ? (
                                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                        ) : (
                                            <Globe className="mr-2 h-4 w-4 text-slate-500" />
                                        )}
                                        Проверить соединение
                                    </Button>
                                </div>
                            </div>

                            <div className="space-y-2 pt-2 border-t border-slate-100">
                                <Label htmlFor="smartshellApiKey" className="text-xs text-slate-500 font-medium">API ключ SmartShell (опционально)</Label>
                                <Input
                                    id="smartshellApiKey"
                                    type="password"
                                    className="h-10 rounded-xl font-mono text-xs"
                                    value={smartshellApiKey}
                                    onChange={(e) => setSmartshellApiKey(e.target.value)}
                                    placeholder="VX3HDdTOzDQ..."
                                />
                            </div>

                            {smartshellTestResult && (
                                <div className={`p-3.5 rounded-xl text-sm font-medium ${smartshellTestResult.success ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-rose-50 text-rose-800 border border-rose-200'}`}>
                                    {smartshellTestResult.message}
                                </div>
                            )}
                        </div>
                    )}
                </div>

                {/* LANGAME MCP Global Integration */}
                <div className="lg:col-span-2">
                    <LangameSettingsSection clubId={clubId} variant="general" />
                </div>

                {/* Polza.ai (LLM) Integration */}
                <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5 sm:p-6">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 mb-5 border-b border-slate-100">
                        <div>
                            <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                                <Sparkles className="h-5 w-5 text-violet-600 shrink-0" />
                                Polza.ai (AI-ассистент)
                            </h3>
                            <p className="text-sm text-slate-500 mt-1">
                                API-ключ для AI-заполнения оборудования, зон и рабочих мест
                            </p>
                        </div>
                        <span className={`self-start sm:self-center shrink-0 whitespace-nowrap inline-flex items-center gap-2 text-xs font-medium ${polzaKeyMask ? 'text-emerald-700' : 'text-slate-500'}`}>
                            <span className={`h-2 w-2 rounded-full ${polzaKeyMask ? 'bg-emerald-500' : 'bg-slate-300'}`} />
                            {polzaKeyMask ? `Сохранён: ${polzaKeyMask}` : 'Ключ не задан'}
                        </span>
                    </div>

                    <div className="space-y-4">
                        <div className="space-y-2">
                            <Label htmlFor="polzaApiKey">API ключ Polza.ai</Label>
                            <Input
                                id="polzaApiKey"
                                type="password"
                                value={polzaKeyInput}
                                onChange={(e) => setPolzaKeyInput(e.target.value)}
                                placeholder="Вставьте ключ Polza.ai (sk-...)"
                                className="h-11 rounded-xl font-mono text-sm"
                            />
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                            <Button
                                type="button"
                                onClick={() => handleSavePolzaKey(polzaKeyInput)}
                                disabled={!polzaKeyInput.trim() || isSavingPolza}
                                className="h-11 rounded-xl px-5"
                            >
                                {isSavingPolza ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                                Сохранить ключ
                            </Button>
                            <Button
                                type="button"
                                variant="outline"
                                onClick={handleTestPolzaKey}
                                disabled={!polzaKeyMask || isTestingPolza}
                                className="h-11 rounded-xl px-4 border-slate-200 hover:bg-slate-50"
                            >
                                {isTestingPolza ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Globe className="mr-2 h-4 w-4 text-slate-500" />}
                                Проверить соединение
                            </Button>
                            {polzaKeyMask && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => handleSavePolzaKey('')}
                                    disabled={isSavingPolza}
                                    className="h-11 rounded-xl px-3.5 border-slate-200 text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                                    title="Удалить ключ"
                                >
                                    <Trash2 className="h-4 w-4" />
                                </Button>
                            )}
                        </div>

                        {polzaStatus && (
                            <div className={`p-3.5 rounded-xl text-sm font-medium ${polzaStatus.ok ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-rose-50 text-rose-800 border border-rose-200'}`}>
                                {polzaStatus.message}
                            </div>
                        )}

                        <div className="bg-slate-50/70 rounded-xl p-4 text-sm border border-slate-200">
                            <p className="font-semibold text-slate-900">
                                Как получить API-ключ Polza.ai:
                            </p>
                            <ol className="mt-2 space-y-1.5 text-slate-600 list-decimal list-inside text-xs sm:text-sm">
                                <li>
                                    Зарегистрируйтесь или войдите на сайте{" "}
                                    <a
                                        href="https://polza.ai"
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="font-medium text-violet-600 hover:text-violet-700 underline underline-offset-2"
                                    >
                                        polza.ai
                                    </a>
                                    .
                                </li>
                                <li>Пополните баланс в личном кабинете на любую минимальную сумму.</li>
                                <li>Откройте раздел <strong>API-ключи</strong>, создайте новый ключ (формата <code className="rounded bg-slate-200/70 px-1 py-0.5 font-mono text-xs">pza_...</code>) и скопируйте его.</li>
                                <li>Вставьте ключ в поле выше, нажмите <strong>«Сохранить ключ»</strong> и проверьте соединение.</li>
                            </ol>
                        </div>
                    </div>
                </div>
            </div>
        </PageShell>
    )
}
