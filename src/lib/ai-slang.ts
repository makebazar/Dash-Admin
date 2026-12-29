export const SLANG_SECTION_MARKER = "=== СЛОВАРЬ СЛЕНГА И НЮАНСЫ ===";
const SLANG_ZONES_SUBHEADER = "## Как гости называют зоны, ПК и тарифы";
const SLANG_RULES_SUBHEADER = "## Локальные правила и нюансы";

export interface SlangMapping {
  target: string;
  synonyms: string;
  note: string;
}

export interface ClubSlangConfig {
  mappings: SlangMapping[];
  rules: string[];
}

const KNOWN_KB_SECTION_RE = /^===\s+.+?\s+===\s*$/m;

export function parseSlangBlock(raw: string): ClubSlangConfig {
  const mappings: SlangMapping[] = [];
  const rules: string[] = [];
  const text = String(raw || "").trim();
  if (!text) return { mappings, rules };

  let mode: "zones" | "rules" = "zones";
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith("Важно:")) continue;
    if (line === SLANG_ZONES_SUBHEADER) {
      mode = "zones";
      continue;
    }
    if (line === SLANG_RULES_SUBHEADER) {
      mode = "rules";
      continue;
    }
    if (!line.startsWith("- ")) continue;
    const body = line.slice(2).trim();
    if (!body) continue;

    if (mode === "rules") {
      rules.push(body);
      continue;
    }

    // Format: "VIP TV 3: випка, 3 випка | Нюанс: Отдельная комната"
    const [leftPart, ...noteParts] = body.split(/\s*\|\s*Нюанс:\s*/i);
    const note = noteParts.join(" | ").trim();
    const colonIdx = leftPart.indexOf(":");
    if (colonIdx > 0) {
      const target = leftPart.slice(0, colonIdx).trim();
      const synonyms = leftPart.slice(colonIdx + 1).trim();
      if (target) {
        mappings.push({ target, synonyms, note });
      }
    } else {
      rules.push(body);
    }
  }

  return { mappings, rules };
}

export function serializeSlangBlock(cfg: ClubSlangConfig): string {
  const cleanMappings = (cfg.mappings || [])
    .map((m) => ({
      target: String(m.target || "").trim(),
      synonyms: String(m.synonyms || "").trim(),
      note: String(m.note || "").trim(),
    }))
    .filter((m) => m.target && (m.synonyms || m.note));

  const cleanRules = (cfg.rules || [])
    .map((r) => String(r || "").trim())
    .filter(Boolean);

  if (cleanMappings.length === 0 && cleanRules.length === 0) return "";

  const lines: string[] = [
    "Важно: всегда сверяй слова гостя с этим словарём до того, как отвечать или уточнять у админа.",
  ];

  if (cleanMappings.length > 0) {
    lines.push("", SLANG_ZONES_SUBHEADER);
    for (const m of cleanMappings) {
      const synPart = m.synonyms ? `: ${m.synonyms}` : ":";
      const notePart = m.note ? ` | Нюанс: ${m.note}` : "";
      lines.push(`- ${m.target}${synPart}${notePart}`);
    }
  }

  if (cleanRules.length > 0) {
    lines.push("", SLANG_RULES_SUBHEADER);
    for (const r of cleanRules) {
      lines.push(`- ${r}`);
    }
  }

  return lines.join("\n").trim();
}

export function extractSlangSectionFromKb(kb: string): string {
  const text = String(kb || "");
  const idx = text.indexOf(SLANG_SECTION_MARKER);
  if (idx === -1) return "";
  const after = text.slice(idx + SLANG_SECTION_MARKER.length);
  // Find next top-level section marker ("=== ... ===" or "<!-- LANGAME_AUTO_SYNC")
  const nextMarker = after.search(/\n(?:===\s+.+?\s+===|<!--\s*LANGAME_AUTO_SYNC)/);
  const slice = nextMarker === -1 ? after : after.slice(0, nextMarker);
  return slice.trim();
}

/**
 * Replaces or appends ONLY the `=== СЛОВАРЬ СЛЕНГА И НЮАНСЫ ===` block inside knowledgeBase,
 * keeping all other sections and LANGAME auto-sync blocks completely intact.
 */
export function upsertSlangBlockInKb(existingKb: string, cfg: ClubSlangConfig): string {
  const text = String(existingKb || "").trim();
  const serialized = serializeSlangBlock(cfg);
  const fullBlock = serialized ? `${SLANG_SECTION_MARKER}\n${serialized}` : "";

  const idx = text.indexOf(SLANG_SECTION_MARKER);
  if (idx !== -1) {
    const before = text.slice(0, idx).trimEnd();
    const afterStart = idx + SLANG_SECTION_MARKER.length;
    const after = text.slice(afterStart);
    const nextMatch = after.match(/\n(?:===\s+.+?\s+===|<!--\s*LANGAME_AUTO_SYNC)/);
    const tail = nextMatch && nextMatch.index !== undefined
      ? after.slice(nextMatch.index + 1).trimStart()
      : "";
    return [before, fullBlock, tail].filter(Boolean).join("\n\n").trim();
  }

  if (!fullBlock) return text;
  if (!text) return fullBlock;
  // Insert before LANGAME auto-sync comment if present, otherwise append
  const lgIdx = text.indexOf("<!-- LANGAME_AUTO_SYNC");
  if (lgIdx !== -1) {
    const before = text.slice(0, lgIdx).trimEnd();
    const after = text.slice(lgIdx).trimStart();
    return [before, fullBlock, after].filter(Boolean).join("\n\n").trim();
  }
  return `${text}\n\n${fullBlock}`;
}

export function extractZonesFromKb(kb: string): string[] {
  const text = String(kb || "");
  const out = new Set<string>();
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim();
    // Match "- **Zone Name** ..." or "- Zone Name (10 ПК)" or "### Zone Name"
    const mBold = t.match(/^-\s+\*\*(.+?)\*\*/);
    if (mBold?.[1]) {
      const z = mBold[1].trim();
      if (z.length >= 2 && z.length <= 45) out.add(z);
      continue;
    }
    const mDash = t.match(/^-\s+([A-Za-zА-Яа-яЁё0-9 +_-]{2,35})\s*\(\d+\s*(?:ПК|мест|PC)/i);
    if (mDash?.[1]) {
      out.add(mDash[1].trim());
    }
  }
  return Array.from(out);
}

/** Deterministic Russian gaming-club slang generator used as instant fallback or starter suggestions. */
export function generateHeuristicSlangForZones(zones: string[]): SlangMapping[] {
  const result: SlangMapping[] = [];
  const seen = new Set<string>();

  for (const raw of zones) {
    const target = String(raw || "").trim();
    if (!target || seen.has(target.toLowerCase())) continue;
    seen.add(target.toLowerCase());

    const low = target.toLowerCase();
    const syns: string[] = [];
    let note = "";

    if (/tv|тв|ps|playstation|плойк|консол/.test(low)) {
      syns.push("плойка", "пс", "сонька", "приставка", "телек");
      if (/vip|вип/.test(low)) {
        syns.push("вип плойка", "випка с теликом", "отдельная с ps");
        note = "VIP-комната с приставкой и ТВ";
      } else {
        note = "Зона PlayStation / ТВ";
      }
      const num = low.match(/\b(\d+)\b/)?.[1];
      if (num) syns.push(`${num} телек`, `тв ${num}`, `вип ${num}`);
    } else if (/bootcamp|буткемп/.test(low)) {
      syns.push("буткемп", "бк", "комната на пятерых", "командная");
      if (/pro|про/.test(low)) syns.push("прошка", "буткемп про", "бк про");
      if (/ultra|ультра/.test(low)) syns.push("ультра", "бк ультра");
      note = "Командная зона / буткемп";
    } else if (/solo|соло|duo|дуо|стрим|stream/.test(low)) {
      syns.push("соло", "одиночка", "стримерская", "отдельная");
      if (/duo|дуо/.test(low)) syns.push("дуо", "на двоих");
      note = "Приватная зона";
    } else if (/vip|вип/.test(low)) {
      syns.push("вип", "випка", "вип зал");
      note = "VIP-зона с повышенным комфортом";
    } else if (/standard|стандарт|общ/.test(low)) {
      syns.push("стандарт", "общий зал", "обычные компы");
      if (/\+|плюс|pro|про/.test(low)) syns.push("стандарт плюс", "стандарт+");
    }

    if (syns.length > 0) {
      result.push({
        target,
        synonyms: Array.from(new Set(syns)).join(", "),
        note,
      });
    }
  }

  return result;
}

export { KNOWN_KB_SECTION_RE };
