"use client";

import { useEffect, useState } from "react";
import {
  X,
  Loader2,
  UserCircle2,
  Upload,
  CheckCircle2,
  AlertCircle,
  Save,
} from "lucide-react";

export interface AccountProfileData {
  accountId: string;
  firstName?: string;
  lastName?: string;
  bio?: string;
  username?: string;
  avatarUrl?: string;
  error?: string;
}

export interface AccountProfileResult {
  accountId: string;
  ok: boolean;
  error?: string;
}

interface Props {
  clubId: string;
  account: {
    id: string;
    label: string;
    channel: "WHATSAPP" | "TELEGRAM" | "MAX";
  };
  socketConnected: boolean;
  incomingProfileData: AccountProfileData | null;
  incomingProfileResult: AccountProfileResult | null;
  onClose: () => void;
}

export function AccountProfileModal({
  clubId,
  account,
  socketConnected,
  incomingProfileData,
  incomingProfileResult,
  onClose,
}: Props) {
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [bio, setBio] = useState("");
  const [username, setUsername] = useState("");
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [avatarBase64, setAvatarBase64] = useState<string | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Request current profile from worker on open
  useEffect(() => {
    let active = true;
    setLoadingProfile(true);
    setMsg(null);

    fetch(`/api/clubs/${clubId}/messenger/accounts/${encodeURIComponent(account.id)}/profile`, {
      cache: "no-store",
    })
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d?.error || "Не удалось запросить профиль");
      })
      .catch((err: any) => {
        if (active) {
          setLoadingProfile(false);
          setMsg({ ok: false, text: err?.message || "Ошибка загрузки профиля" });
        }
      });

    // Safety timeout if worker doesn't return profile data (or Socket.IO is unavailable)
    const fallbackTimer = setTimeout(() => {
      if (active) setLoadingProfile(false);
    }, 6000);

    return () => {
      active = false;
      clearTimeout(fallbackTimer);
    };
  }, [clubId, account.id]);

  // Receive live profile data via Socket.IO
  useEffect(() => {
    if (!incomingProfileData || incomingProfileData.accountId !== account.id) return;
    setLoadingProfile(false);
    if (incomingProfileData.error) {
      setMsg({ ok: false, text: incomingProfileData.error });
      return;
    }
    if (incomingProfileData.firstName !== undefined) setFirstName(incomingProfileData.firstName);
    if (incomingProfileData.lastName !== undefined) setLastName(incomingProfileData.lastName);
    if (incomingProfileData.bio !== undefined) setBio(incomingProfileData.bio);
    if (incomingProfileData.username !== undefined) setUsername(incomingProfileData.username);
    if (incomingProfileData.avatarUrl) setAvatarPreview(incomingProfileData.avatarUrl);
  }, [incomingProfileData, account.id]);

  // Receive live profile update result via Socket.IO
  useEffect(() => {
    if (!incomingProfileResult || incomingProfileResult.accountId !== account.id) return;
    setSaving(false);
    if (incomingProfileResult.ok) {
      setAvatarBase64(undefined);
      setMsg({ ok: true, text: "Профиль аккаунта успешно обновлён в мессенджере!" });
    } else {
      setMsg({
        ok: false,
        text: incomingProfileResult.error || "Не удалось обновить профиль",
      });
    }
  }, [incomingProfileResult, account.id]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 3.5 * 1024 * 1024) {
      setMsg({ ok: false, text: "Файл слишком большой (максимум 3.5 МБ)" });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      setAvatarPreview(dataUrl);
      setAvatarBase64(dataUrl);
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setMsg(null);
    try {
      const res = await fetch(
        `/api/clubs/${clubId}/messenger/accounts/${encodeURIComponent(account.id)}/profile`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            firstName: firstName.trim(),
            lastName: lastName.trim(),
            bio: bio.trim(),
            ...(avatarBase64 ? { avatarBase64 } : {}),
          }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Ошибка сохранения профиля");

      if (!socketConnected) {
        setSaving(false);
        setAvatarBase64(undefined);
        setMsg({
          ok: true,
          text: "Задача на обновление профиля отправлена в мессенджер.",
        });
      }
    } catch (err: any) {
      setSaving(false);
      setMsg({ ok: false, text: err?.message || "Ошибка обновления профиля" });
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Профиль аккаунта · {account.label}
            </h2>
            <p className="text-[11px] text-slate-500">
              Изменение имени, описания (bio) и аватара прямо в {account.channel}
              {username ? ` (@${username})` : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {loadingProfile && (
          <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Загружаем текущий профиль из мессенджера...
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-3.5">
          {/* Avatar */}
          <div className="flex items-center gap-3.5">
            {avatarPreview ? (
              <img
                src={avatarPreview}
                alt="Аватар"
                className="h-14 w-14 rounded-full border border-slate-200 object-cover shrink-0"
              />
            ) : (
              <div className="flex h-14 w-14 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-400 shrink-0">
                <UserCircle2 className="h-8 w-8" />
              </div>
            )}
            <div className="space-y-1">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
                <Upload className="h-3.5 w-3.5" />
                Выбрать аватар
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
              <p className="text-[10px] text-slate-400">JPG, PNG или WebP до 3.5 МБ</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Имя</label>
              <input
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                placeholder="Например: Администратор"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-slate-900"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Фамилия</label>
              <input
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                placeholder="Клуба (опционально)"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-slate-900"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              О себе / Bio
            </label>
            <textarea
              rows={3}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Компьютерный клуб · Бронь ПК 24/7"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-slate-900"
            />
          </div>

          {msg && (
            <div
              className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs ${
                msg.ok
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-rose-200 bg-rose-50 text-rose-700"
              }`}
            >
              {msg.ok ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0" />
              )}
              <span>{msg.text}</span>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Закрыть
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              Сохранить в мессенджере
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
