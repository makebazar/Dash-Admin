const STATUS_RU: Record<string, string> = {
  active: "Активный постоянник",
  cooling: "Остывающий",
  churned: "Давно не был",
  newbie: "Новичок",
};

const TIME_RU: Record<string, string> = {
  morning: "Утро",
  day: "День",
  evening: "Вечер",
  night: "Ночь",
};

const PERSONA_RU: Record<string, string> = {
  night_owl: "Ночной игрок",
  console: "Консольщик (PS)",
  bootcamp: "Буткемп-игрок",
  vip: "VIP-зона",
};

const DAY_PATTERN_RU: Record<string, string> = {
  weekend: "чаще в выходные",
  weekday: "чаще в будни",
  mixed: "будни и выходные",
};

/**
 * Formats a full club CRM guest profile note for syncing into DashChat contact.notes.
 * Shared by guest-card lookup and shift-fill campaign sending so full data is never overwritten.
 */
export function formatClubProfileNote(g: any): string {
  const parts: string[] = [];

  const statusTag =
    g?.isWhale || g?.valueCategory === "diamond"
      ? "VIP-гость"
      : g?.status && STATUS_RU[g.status]
        ? STATUS_RU[g.status]
        : "";
  const personaTag =
    g?.gamerPersona && PERSONA_RU[g.gamerPersona] ? PERSONA_RU[g.gamerPersona] : "";
  if (statusTag || personaTag) {
    parts.push([statusTag, personaTag].filter(Boolean).join(", "));
  }

  // Zones (multi-zone if available, else favoriteZone)
  if (Array.isArray(g?.topZones) && g.topZones.length > 0) {
    const zStr = g.topZones
      .slice(0, 3)
      .map((z: any) =>
        z.hours > 0 ? `${z.zone} (${Math.round(z.hours)}ч)` : String(z.zone)
      )
      .join(", ");
    parts.push(`Зоны: ${zStr}`);
  } else if (g?.favoriteZone && g.favoriteZone !== "Не определена") {
    parts.push(`Любимая зона: ${g.favoriteZone}`);
  }

  // PCs / seats (multi-PC if available, with explicit zone tag so AI never confuses PC and zone)
  if (Array.isArray(g?.topSeatsDetailed) && g.topSeatsDetailed.length > 0) {
    const sStr = g.topSeatsDetailed
      .slice(0, 5)
      .map((s: any) => {
        const zPart = s.zone ? ` [${s.zone}]` : "";
        const cPart = s.count > 1 ? ` (${s.count} раз)` : "";
        return `${s.seat}${zPart}${cPart}`;
      })
      .join(", ");
    parts.push(`Любимые ПК и их зоны: ${sStr}`);
  } else if (Array.isArray(g?.topSeats) && g.topSeats.length > 0) {
    parts.push(`Любимые ПК: ${g.topSeats.slice(0, 4).join(", ")}`);
  } else if (g?.favoriteSeat) {
    parts.push(`Любимый ПК: ${g.favoriteSeat}`);
  }

  // Balance & bonuses
  const balMain = Math.round(Number(g?.balance) || 0);
  const balBonus = Math.round(Number(g?.bonusBalance) || 0);
  if (balMain > 0 || balBonus > 0) {
    parts.push(`Баланс: ${balMain} ₽${balBonus > 0 ? ` + ${balBonus} бонусов` : ""}`);
  }

  // Visits, hours, avg check, LTV
  const visits = Number(g?.visits) || 0;
  const hours = g?.playedHours ? Math.round(Number(g.playedHours) * 10) / 10 : 0;
  const totalSpent = Math.round(Number(g?.totalSpent) || 0);
  if (visits > 0 || hours > 0) {
    const avgCheck = visits > 0 && totalSpent > 0 ? Math.round(totalSpent / visits) : 0;
    const avgHrs = visits > 0 && hours > 0 ? Math.round((hours / visits) * 10) / 10 : 0;
    let act = `Визитов: ${visits}`;
    if (hours > 0) act += ` (${hours}ч${avgHrs > 0 ? `, ~${avgHrs}ч/виз.` : ""})`;
    if (avgCheck > 0) act += `, ср. чек ${avgCheck} ₽`;
    if (totalSpent > 0) act += `, LTV ${totalSpent} ₽`;
    parts.push(act);
  }

  // Bar / shop
  const spentShop = Math.round(Number(g?.spentShop) || 0);
  if (spentShop > 0) {
    parts.push(`Бар/магазин: ${spentShop} ₽`);
  }

  // Last visit
  if (g?.daysSince !== null && g?.daysSince !== undefined) {
    parts.push(g.daysSince === 0 ? "Был сегодня" : `Не был: ${g.daysSince} дн.`);
  }

  // Habits: time, days, night sessions
  const habitBits: string[] = [];
  if (g?.preferredTime && TIME_RU[g.preferredTime]) {
    habitBits.push(TIME_RU[g.preferredTime]);
  }
  if (Array.isArray(g?.topDays) && g.topDays.length > 0) {
    habitBits.push(`дни: ${g.topDays.slice(0, 3).join(", ")}`);
  } else if (g?.favoriteDay) {
    habitBits.push(`день: ${g.favoriteDay}`);
  }
  if (g?.dayPattern && DAY_PATTERN_RU[g.dayPattern]) {
    habitBits.push(DAY_PATTERN_RU[g.dayPattern]);
  }
  if (Number(g?.nightSessionsCount) > 0) {
    habitBits.push(`ночных сессий: ${g.nightSessionsCount}`);
  }
  if (habitBits.length > 0) {
    parts.push(`Привычки: ${habitBits.join(", ")}`);
  }

  // Tariff & packages
  if (g?.favoriteTariff) {
    const pkgCnt = Number(g?.packageCount) || 0;
    parts.push(
      `Тариф: ${g.favoriteTariff}${pkgCnt > 0 ? ` (пакетов: ${pkgCnt})` : ""}`
    );
  }

  // Preferred topup method
  const tApp = Number(g?.topupApp) || 0;
  const tLk = Number(g?.topupLK) || 0;
  const tAdm = Number(g?.topupAdmin) || 0;
  if (tApp + tLk + tAdm > 0) {
    const topupLabel =
      tApp >= tLk && tApp >= tAdm
        ? "приложение"
        : tLk >= tApp && tLk >= tAdm
          ? "личный кабинет"
          : "касса/админ";
    parts.push(`Пополняет чаще через: ${topupLabel}`);
  }

  // Active / upcoming booking from LANGAME
  if (g?.activeBooking?.dateStart) {
    const b = g.activeBooking;
    const seatPart = [b.pc, b.zone ? `[${b.zone}]` : ""].filter(Boolean).join(" ");
    parts.push(`Активная бронь: ${seatPart ? `${seatPart}, ` : ""}${b.dateStart}${b.dateStop ? `–${b.dateStop}` : ""}`);
  } else if (Number(g?.noShowCount) > 0) {
    parts.push(`Неявки по броням: ${g.noShowCount}`);
  }

  return parts.length > 0 ? `[Клубная CRM] ${parts.join(" | ")}` : "";
}
