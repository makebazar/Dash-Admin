import { query } from "@/db";

export type FurnitureKind =
  | "reception"
  | "sofa"
  | "fridge"
  | "tv"
  | "ac"
  | "wc"
  | "table"
  | "entrance";

export interface MapSeat {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  zone?: string;
  langameUuid?: string;
  workstationId?: string;
  rotation?: number; // 0 | 90 | 180 | 270
}

export interface MapWall {
  id: string;
  type: "wall";
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  thickness?: number;
}

export interface MapDoor {
  id: string;
  type: "door";
  x: number;
  y: number;
  w: number;
  rotation: number;
}

export interface MapArrow {
  id: string;
  type: "arrow";
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  label?: string;
}

export interface MapLabel {
  id: string;
  type: "label";
  x: number;
  y: number;
  text: string;
  fontSize?: number;
}

export interface MapFurniture {
  id: string;
  type: "furniture";
  kind: FurnitureKind;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  label?: string;
}

export type MapElement = MapWall | MapDoor | MapArrow | MapLabel | MapFurniture;

export interface ClubMapLayout {
  canvasWidth: number;
  canvasHeight: number;
  gridSize: number;
  seats: MapSeat[];
  elements: MapElement[];
}

export interface DailyDeviceMetric {
  uuid: string;
  name: string;
  zoneId: number | null;
  zoneName: string;
  hours: number;
  money: number;
}

export interface DailyLoadingPoint {
  date: string; // YYYY-MM-DD
  devices: DailyDeviceMetric[];
}

export interface MapAnalyticsPayload {
  fetchedAt: string;
  dateFrom: string;
  dateTo: string;
  days: number;
  daily: DailyLoadingPoint[];
  snapshotByPc: Record<
    string,
    { sessions: number; uniqueGuests: number; rub: number; bonus: number }
  >;
}

export const DEFAULT_CLUB_MAP_LAYOUT: ClubMapLayout = {
  canvasWidth: 1000,
  canvasHeight: 640,
  gridSize: 20,
  seats: [],
  elements: [],
};

export const FURNITURE_META: Record<
  FurnitureKind,
  { label: string; short: string; defaultW: number; defaultH: number }
> = {
  reception: { label: "Ресепшн / Админ", short: "Ресепшн", defaultW: 120, defaultH: 48 },
  sofa: { label: "Диван / Лаунж", short: "Диван", defaultW: 96, defaultH: 44 },
  fridge: { label: "Холодильник / Бар", short: "Бар", defaultW: 52, defaultH: 44 },
  tv: { label: "ТВ / PS зона", short: "ТВ / PS", defaultW: 84, defaultH: 32 },
  ac: { label: "Кондиционер", short: "Кондей", defaultW: 64, defaultH: 24 },
  wc: { label: "Туалет", short: "WC", defaultW: 56, defaultH: 56 },
  table: { label: "Стол / Тумба", short: "Стол", defaultW: 72, defaultH: 48 },
  entrance: { label: "Вход / Выход", short: "Вход", defaultW: 76, defaultH: 28 },
};

let mapTableEnsured = false;

export async function ensureClubFloorMapsTable() {
  if (mapTableEnsured) return;
  await query(`
    CREATE TABLE IF NOT EXISTS club_floor_maps (
      club_id INTEGER PRIMARY KEY REFERENCES clubs(id) ON DELETE CASCADE,
      layout JSONB NOT NULL DEFAULT '{}'::jsonb,
      analytics_cache JSONB NOT NULL DEFAULT '{}'::jsonb,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  mapTableEnsured = true;
}

export function normalizeLayout(raw: any): ClubMapLayout {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_CLUB_MAP_LAYOUT };
  const canvasWidth = Number(raw.canvasWidth) > 200 ? Math.min(Number(raw.canvasWidth), 2400) : 1000;
  const canvasHeight = Number(raw.canvasHeight) > 200 ? Math.min(Number(raw.canvasHeight), 1800) : 640;
  const gridSize = Number(raw.gridSize) >= 10 ? Math.min(Number(raw.gridSize), 50) : 20;
  const seats = Array.isArray(raw.seats) ? raw.seats : [];
  const elements = Array.isArray(raw.elements) ? raw.elements : [];
  return { canvasWidth, canvasHeight, gridSize, seats, elements };
}

export function normalizePcKey(raw: string): string {
  return String(raw || "")
    .replace(/[\u2800\u00A0]/g, " ")
    .replace(/^№\s*/i, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function extractPcNumber(raw: string): string | null {
  const cleaned = normalizePcKey(raw);
  const m = cleaned.match(/(\d+)\s*$/);
  return m ? String(Number(m[1])) : null;
}

/**
 * Converts LANGAME GET /club_schema_admin/{club} (or /club_schema/{club}) items
 * into our normalized canvas coordinates (1000x640) while preserving relative geometry.
 */
export function convertLangameSchemaToSeats(
  schemaResponse: any,
  devicesList: Array<{ UUID?: string; name?: string; pc_number?: string; text?: string }> = [],
  zoneByUuid: Map<string, string> = new Map(),
  workstations: Array<{ id: string; name: string; zone: string | null }> = []
): MapSeat[] {
  const rawItems: any[] = Array.isArray(schemaResponse?.item?.data)
    ? schemaResponse.item.data
    : Array.isArray(schemaResponse?.data)
      ? schemaResponse.data
      : [];

  const allSeats = rawItems.filter((it) => it?.scheme_type === "seat");
  if (allSeats.length === 0) return [];

  // LANGAME stores both tablet and mobile layouts; prefer tablet for floor plan
  const tabletSeats = allSeats.filter((it) => it?.display === "tablet");
  const chosen = tabletSeats.length > 0 ? tabletSeats : allSeats;

  const deviceByUuid = new Map<string, { name?: string; text?: string }>();
  for (const d of devicesList) {
    if (d?.UUID) {
      deviceByUuid.set(String(d.UUID).toUpperCase(), {
        name: d.name ? String(d.name).trim() : undefined,
        text: d.text ? String(d.text).replace(/[\u2800\u00A0]+/g, " ").trim() : undefined,
      });
    }
  }

  // Compute bounding box of LANGAME coordinates
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const s of chosen) {
    const x = Number(s.x || 0);
    const y = Number(s.y || 0);
    const w = Math.max(Number(s.width || 2), 0.5);
    const h = Math.max(Number(s.height || 1.75), 0.5);
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x + w > maxX) maxX = x + w;
    if (y + h > maxY) maxY = y + h;
  }

  const spanX = Math.max(maxX - minX, 1);
  const spanY = Math.max(maxY - minY, 1);

  const canvasW = 1000;
  const canvasH = 640;
  const pad = 48;
  const scale = Math.min((canvasW - pad * 2) / spanX, (canvasH - pad * 2) / spanY);

  const contentW = spanX * scale;
  const contentH = spanY * scale;
  const offsetX = Math.round((canvasW - contentW) / 2);
  const offsetY = Math.round((canvasH - contentH) / 2);

  const snap = (v: number) => Math.round(v / 5) * 5;

  // Prepare workstation lookup by normalized name or trailing number
  const wsByNorm = new Map<string, { id: string; name: string; zone: string | null }>();
  const wsByNum = new Map<string, { id: string; name: string; zone: string | null }>();
  for (const ws of workstations) {
    wsByNorm.set(normalizePcKey(ws.name), ws);
    const num = extractPcNumber(ws.name);
    if (num && !wsByNum.has(num)) wsByNum.set(num, ws);
  }

  const seenUuid = new Set<string>();
  const result: MapSeat[] = [];

  for (let i = 0; i < chosen.length; i++) {
    const s = chosen[i];
    const uuid = s.UUID ? String(s.UUID).toUpperCase() : "";
    if (uuid && seenUuid.has(uuid)) continue;
    if (uuid) seenUuid.add(uuid);

    const dev = uuid ? deviceByUuid.get(uuid) : undefined;
    const rawText = String(s.text || dev?.name || `ПК ${i + 1}`)
      .replace(/[\u2800\u00A0]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    const matchedWs =
      (dev?.name ? wsByNorm.get(normalizePcKey(dev.name)) : undefined) ||
      wsByNorm.get(normalizePcKey(rawText)) ||
      (dev?.name && extractPcNumber(dev.name) ? wsByNum.get(extractPcNumber(dev.name)!) : undefined) ||
      (extractPcNumber(rawText) ? wsByNum.get(extractPcNumber(rawText)!) : undefined);

    const zone =
      (uuid ? zoneByUuid.get(uuid) : undefined) ||
      matchedWs?.zone ||
      undefined;

    const x = snap(offsetX + (Number(s.x || 0) - minX) * scale);
    const y = snap(offsetY + (Number(s.y || 0) - minY) * scale);
    const w = Math.max(36, snap(Math.max(Number(s.width || 2), 0.5) * scale - 4));
    const h = Math.max(28, snap(Math.max(Number(s.height || 1.75), 0.5) * scale - 4));

    result.push({
      id: uuid ? `seat-${uuid.slice(0, 8).toLowerCase()}` : `seat-${i + 1}`,
      x,
      y,
      w,
      h,
      label: rawText,
      zone,
      langameUuid: uuid || undefined,
      workstationId: matchedWs?.id,
      rotation: 0,
    });
  }

  return result;
}
