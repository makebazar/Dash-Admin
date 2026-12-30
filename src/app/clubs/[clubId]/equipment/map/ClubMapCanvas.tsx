"use client";

import React, { useMemo, useRef, useState } from "react";
import { ZoomIn, ZoomOut, Maximize2 } from "lucide-react";
import {
  FURNITURE_META,
  type ClubMapLayout,
  type FurnitureKind,
  type MapArrow,
  type MapDoor,
  type MapElement,
  type MapFurniture,
  type MapLabel,
  type MapSeat,
  type MapWall,
} from "@/lib/club-map";

export type EditorTool =
  | "select"
  | "wall"
  | "door"
  | "arrow"
  | "label"
  | `furniture:${FurnitureKind}`;

export type SelectedItem =
  | { kind: "seat"; id: string }
  | { kind: "element"; id: string }
  | null;

export type HeatmapMetricMode = "load" | "money" | "zone_diff";

export interface SeatHeatmapData {
  avgHoursPerDay: number;
  loadPercent: number; // avgHoursPerDay / 24 * 100
  totalHours: number;
  totalMoney: number;
  avgMoneyPerDay: number;
  zoneName: string;
  zoneAvgHours: number;
  zoneAvgMoney: number;
  diffVsZonePercent: number; // e.g. +22 or -35
  daysCount: number;
  daily: Array<{ date: string; hours: number; money: number }>;
  sessions?: number;
  uniqueGuests?: number;
}

interface ClubMapCanvasProps {
  layout: ClubMapLayout;
  mode: "heatmap" | "editor";
  activeTool: EditorTool;
  selected: SelectedItem;
  onSelect: (sel: SelectedItem) => void;
  onChangeLayout: (next: ClubMapLayout) => void;
  onFinishTool?: () => void;
  heatmapBySeatId?: Record<string, SeatHeatmapData>;
  metricMode?: HeatmapMetricMode;
  metricBounds?: { min: number; max: number };
  highlightedSeatId?: string | null;
}

const SNAP = 10;
const snap = (v: number) => Math.round(v / SNAP) * SNAP;

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}

function getHeatColors(
  data: SeatHeatmapData | undefined,
  metricMode: HeatmapMetricMode,
  bounds: { min: number; max: number }
): { fill: string; stroke: string; text: string; subtext: string } {
  if (!data || data.daysCount === 0) {
    return {
      fill: "#f1f5f9",
      stroke: "#cbd5e1",
      text: "#475569",
      subtext: "#64748b",
    };
  }

  let ratio = 0.5;
  if (metricMode === "zone_diff") {
    // Map -50%..+50% to 0..1
    ratio = clamp((data.diffVsZonePercent + 50) / 100, 0, 1);
  } else {
    const val = metricMode === "load" ? data.loadPercent : data.totalMoney;
    const span = Math.max(bounds.max - bounds.min, 0.001);
    ratio = clamp((val - bounds.min) / span, 0, 1);
  }

  // Intuitive 5-stop heat scale: cool blue (cold/underused) -> cyan -> amber -> orange -> hot emerald/coral
  // Actually for PC clubs: cold = blue/indigo (empty), medium = amber/yellow, hot = emerald/green OR warm red/orange.
  // Classic thermal heatmap: cold blue -> teal -> amber -> orange -> hot red/rose
  if (ratio < 0.2) {
    return { fill: "#dbeafe", stroke: "#60a5fa", text: "#1e3a8a", subtext: "#1d4ed8" };
  }
  if (ratio < 0.4) {
    return { fill: "#ccfbf1", stroke: "#2dd4bf", text: "#134e4a", subtext: "#0f766e" };
  }
  if (ratio < 0.6) {
    return { fill: "#fef3c7", stroke: "#fbbf24", text: "#78350f", subtext: "#b45309" };
  }
  if (ratio < 0.8) {
    return { fill: "#ffedd5", stroke: "#fb923c", text: "#7c2d12", subtext: "#c2410c" };
  }
  return { fill: "#fecdd3", stroke: "#f43f5e", text: "#881337", subtext: "#be123c" };
}

function formatCompactMoney(val: number): string {
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}M₽`;
  if (val >= 10_000) return `${Math.round(val / 1000)}к₽`;
  if (val >= 1_000) return `${(val / 1000).toFixed(1)}к₽`;
  return `${Math.round(val)}₽`;
}

export function ClubMapCanvas({
  layout,
  mode,
  activeTool,
  selected,
  onSelect,
  onChangeLayout,
  onFinishTool,
  heatmapBySeatId = {},
  metricMode = "load",
  metricBounds = { min: 0, max: 100 },
  highlightedSeatId,
}: ClubMapCanvasProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });

  // Active drag state
  const dragRef = useRef<{
    type:
      | "pan"
      | "seat"
      | "element"
      | "line_p1"
      | "line_p2"
      | "draw_line";
    id?: string;
    startClientX: number;
    startClientY: number;
    startSvgX: number;
    startSvgY: number;
    origPan?: { x: number; y: number };
    origSeat?: MapSeat;
    origEl?: MapElement;
    drawKind?: "wall" | "arrow";
  } | null>(null);

  const [draftLine, setDraftLine] = useState<{
    kind: "wall" | "arrow";
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);

  const clientToSvg = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    const vbW = layout.canvasWidth / zoom;
    const vbH = layout.canvasHeight / zoom;
    const vbX = pan.x;
    const vbY = pan.y;
    const x = vbX + ((clientX - rect.left) / Math.max(rect.width, 1)) * vbW;
    const y = vbY + ((clientY - rect.top) / Math.max(rect.height, 1)) * vbH;
    return { x, y };
  };

  const viewBox = useMemo(() => {
    const vbW = layout.canvasWidth / zoom;
    const vbH = layout.canvasHeight / zoom;
    return `${pan.x} ${pan.y} ${vbW} ${vbH}`;
  }, [layout.canvasWidth, layout.canvasHeight, zoom, pan]);

  const handleZoom = (delta: number) => {
    setZoom((prev) => {
      const next = clamp(Number((prev + delta).toFixed(2)), 0.6, 2.5);
      if (next === prev) return prev;
      // Keep center stable
      const oldW = layout.canvasWidth / prev;
      const oldH = layout.canvasHeight / prev;
      const newW = layout.canvasWidth / next;
      const newH = layout.canvasHeight / next;
      setPan((p) => ({
        x: p.x + (oldW - newW) / 2,
        y: p.y + (oldH - newH) / 2,
      }));
      return next;
    });
  };

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handleBgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    const pt = clientToSvg(e.clientX, e.clientY);

    if (mode === "editor" && (activeTool === "wall" || activeTool === "arrow")) {
      const sx = snap(pt.x);
      const sy = snap(pt.y);
      dragRef.current = {
        type: "draw_line",
        drawKind: activeTool,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startSvgX: sx,
        startSvgY: sy,
      };
      setDraftLine({ kind: activeTool, x1: sx, y1: sy, x2: sx, y2: sy });
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    if (mode === "editor" && activeTool === "door") {
      const id = `door-${Date.now()}`;
      const el: MapDoor = {
        id,
        type: "door",
        x: snap(pt.x - 20),
        y: snap(pt.y - 20),
        w: 44,
        rotation: 0,
      };
      onChangeLayout({ ...layout, elements: [...layout.elements, el] });
      onSelect({ kind: "element", id });
      onFinishTool?.();
      return;
    }

    if (mode === "editor" && activeTool === "label") {
      const id = `lbl-${Date.now()}`;
      const el: MapLabel = {
        id,
        type: "label",
        x: snap(pt.x),
        y: snap(pt.y),
        text: "Зона / Вход",
        fontSize: 15,
      };
      onChangeLayout({ ...layout, elements: [...layout.elements, el] });
      onSelect({ kind: "element", id });
      onFinishTool?.();
      return;
    }

    if (mode === "editor" && activeTool.startsWith("furniture:")) {
      const kind = activeTool.slice("furniture:".length) as FurnitureKind;
      const meta = FURNITURE_META[kind];
      const id = `furn-${Date.now()}`;
      const el: MapFurniture = {
        id,
        type: "furniture",
        kind,
        x: snap(pt.x - meta.defaultW / 2),
        y: snap(pt.y - meta.defaultH / 2),
        w: meta.defaultW,
        h: meta.defaultH,
        rotation: 0,
        label: meta.short,
      };
      onChangeLayout({ ...layout, elements: [...layout.elements, el] });
      onSelect({ kind: "element", id });
      onFinishTool?.();
      return;
    }

    // Background drag -> pan
    onSelect(null);
    dragRef.current = {
      type: "pan",
      startClientX: e.clientX,
      startClientY: e.clientY,
      startSvgX: pt.x,
      startSvgY: pt.y,
      origPan: { ...pan },
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const pt = clientToSvg(e.clientX, e.clientY);

    if (drag.type === "pan" && drag.origPan) {
      const svg = svgRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      const scaleX = (layout.canvasWidth / zoom) / Math.max(rect.width, 1);
      const scaleY = (layout.canvasHeight / zoom) / Math.max(rect.height, 1);
      setPan({
        x: drag.origPan.x - (e.clientX - drag.startClientX) * scaleX,
        y: drag.origPan.y - (e.clientY - drag.startClientY) * scaleY,
      });
      return;
    }

    if (drag.type === "draw_line" && drag.drawKind) {
      setDraftLine({
        kind: drag.drawKind,
        x1: drag.startSvgX,
        y1: drag.startSvgY,
        x2: snap(pt.x),
        y2: snap(pt.y),
      });
      return;
    }

    const dx = pt.x - drag.startSvgX;
    const dy = pt.y - drag.startSvgY;

    if (drag.type === "seat" && drag.origSeat) {
      const orig = drag.origSeat;
      const nx = snap(orig.x + dx);
      const ny = snap(orig.y + dy);
      onChangeLayout({
        ...layout,
        seats: layout.seats.map((s) => (s.id === orig.id ? { ...s, x: nx, y: ny } : s)),
      });
      return;
    }

    if (drag.type === "element" && drag.origEl) {
      const orig = drag.origEl;
      onChangeLayout({
        ...layout,
        elements: layout.elements.map((el) => {
          if (el.id !== orig.id) return el;
          if (el.type === "wall" || el.type === "arrow") {
            const o = orig as MapWall | MapArrow;
            const sdx = snap(dx);
            const sdy = snap(dy);
            return { ...el, x1: o.x1 + sdx, y1: o.y1 + sdy, x2: o.x2 + sdx, y2: o.y2 + sdy };
          }
          const o = orig as MapDoor | MapLabel | MapFurniture;
          return { ...el, x: snap(o.x + dx), y: snap(o.y + dy) };
        }),
      });
      return;
    }

    if ((drag.type === "line_p1" || drag.type === "line_p2") && drag.origEl) {
      const origId = drag.origEl.id;
      const nx = snap(pt.x);
      const ny = snap(pt.y);
      onChangeLayout({
        ...layout,
        elements: layout.elements.map((el) => {
          if (el.id !== origId || (el.type !== "wall" && el.type !== "arrow")) return el;
          return drag.type === "line_p1"
            ? { ...el, x1: nx, y1: ny }
            : { ...el, x2: nx, y2: ny };
        }),
      });
    }
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag) return;

    if (drag.type === "draw_line" && draftLine) {
      const dist = Math.hypot(draftLine.x2 - draftLine.x1, draftLine.y2 - draftLine.y1);
      if (dist >= 15) {
        const id = `${draftLine.kind}-${Date.now()}`;
        const newEl: MapElement =
          draftLine.kind === "wall"
            ? {
                id,
                type: "wall",
                x1: draftLine.x1,
                y1: draftLine.y1,
                x2: draftLine.x2,
                y2: draftLine.y2,
                thickness: 6,
              }
            : {
                id,
                type: "arrow",
                x1: draftLine.x1,
                y1: draftLine.y1,
                x2: draftLine.x2,
                y2: draftLine.y2,
              };
        onChangeLayout({ ...layout, elements: [...layout.elements, newEl] });
        onSelect({ kind: "element", id });
      }
      setDraftLine(null);
    }

    dragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const startDragSeat = (e: React.PointerEvent, seat: MapSeat) => {
    e.stopPropagation();
    onSelect({ kind: "seat", id: seat.id });
    if (mode !== "editor" || activeTool !== "select") return;
    const pt = clientToSvg(e.clientX, e.clientY);
    dragRef.current = {
      type: "seat",
      id: seat.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startSvgX: pt.x,
      startSvgY: pt.y,
      origSeat: { ...seat },
    };
    svgRef.current?.setPointerCapture(e.pointerId);
  };

  const startDragElement = (e: React.PointerEvent, el: MapElement) => {
    e.stopPropagation();
    if (mode !== "editor") return;
    onSelect({ kind: "element", id: el.id });
    if (activeTool !== "select") return;
    const pt = clientToSvg(e.clientX, e.clientY);
    dragRef.current = {
      type: "element",
      id: el.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startSvgX: pt.x,
      startSvgY: pt.y,
      origEl: { ...el },
    };
    svgRef.current?.setPointerCapture(e.pointerId);
  };

  const startDragEndpoint = (
    e: React.PointerEvent,
    el: MapWall | MapArrow,
    which: "line_p1" | "line_p2"
  ) => {
    e.stopPropagation();
    if (mode !== "editor") return;
    const pt = clientToSvg(e.clientX, e.clientY);
    dragRef.current = {
      type: which,
      id: el.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startSvgX: pt.x,
      startSvgY: pt.y,
      origEl: { ...el },
    };
    svgRef.current?.setPointerCapture(e.pointerId);
  };

  const renderFurniture = (el: MapFurniture, isSelected: boolean) => {
    const cx = el.x + el.w / 2;
    const cy = el.y + el.h / 2;
    const stroke = isSelected ? "#4f46e5" : "#94a3b8";
    const fill =
      el.kind === "reception"
        ? "#eef2ff"
        : el.kind === "sofa"
          ? "#f5f3ff"
          : el.kind === "ac"
            ? "#e0f2fe"
            : el.kind === "entrance"
              ? "#ecfdf5"
              : "#f8fafc";

    return (
      <g
        key={el.id}
        transform={`rotate(${el.rotation || 0} ${cx} ${cy})`}
        onPointerDown={(e) => startDragElement(e, el)}
        className={mode === "editor" ? "cursor-move" : ""}
      >
        <rect
          x={el.x}
          y={el.y}
          width={el.w}
          height={el.h}
          rx={el.kind === "sofa" ? 10 : 6}
          fill={fill}
          stroke={stroke}
          strokeWidth={isSelected ? 2.5 : 1.5}
          strokeDasharray={el.kind === "entrance" ? "5 3" : undefined}
        />
        {/* Subtle architectural details per furniture kind */}
        {el.kind === "sofa" && (
          <rect
            x={el.x + 4}
            y={el.y + 4}
            width={el.w - 8}
            height={Math.max(8, el.h * 0.28)}
            rx={4}
            fill="#ddd6fe"
          />
        )}
        {el.kind === "ac" && (
          <>
            <line
              x1={el.x + 8}
              y1={el.y + el.h - 6}
              x2={el.x + el.w - 8}
              y2={el.y + el.h - 6}
              stroke="#38bdf8"
              strokeWidth={2}
            />
            <line
              x1={cx - 10}
              y1={el.y + el.h + 3}
              x2={cx - 14}
              y2={el.y + el.h + 11}
              stroke="#38bdf8"
              strokeWidth={1.5}
              strokeDasharray="2 2"
            />
            <line
              x1={cx}
              y1={el.y + el.h + 3}
              x2={cx}
              y2={el.y + el.h + 12}
              stroke="#38bdf8"
              strokeWidth={1.5}
              strokeDasharray="2 2"
            />
            <line
              x1={cx + 10}
              y1={el.y + el.h + 3}
              x2={cx + 14}
              y2={el.y + el.h + 11}
              stroke="#38bdf8"
              strokeWidth={1.5}
              strokeDasharray="2 2"
            />
          </>
        )}
        {el.kind === "tv" && (
          <rect
            x={el.x + 6}
            y={el.y + 4}
            width={el.w - 12}
            height={5}
            rx={2}
            fill="#334155"
          />
        )}
        <text
          x={cx}
          y={cy + (el.kind === "sofa" ? 5 : 4)}
          textAnchor="middle"
          fontSize={11}
          fontWeight={600}
          fill="#334155"
          className="pointer-events-none select-none"
        >
          {el.label || FURNITURE_META[el.kind].short}
        </text>
      </g>
    );
  };

  const renderDoor = (el: MapDoor, isSelected: boolean) => {
    const r = el.w || 44;
    const cx = el.x + r / 2;
    const cy = el.y + r / 2;
    const color = isSelected ? "#4f46e5" : "#475569";

    return (
      <g
        key={el.id}
        transform={`rotate(${el.rotation || 0} ${cx} ${cy})`}
        onPointerDown={(e) => startDragElement(e, el)}
        className={mode === "editor" ? "cursor-move" : ""}
      >
        {/* Invisible hit area */}
        <rect x={el.x} y={el.y} width={r} height={r} fill="transparent" />
        {/* Door leaf */}
        <line
          x1={el.x}
          y1={el.y + r}
          x2={el.x}
          y2={el.y}
          stroke={color}
          strokeWidth={3.5}
          strokeLinecap="round"
        />
        {/* Swing arc */}
        <path
          d={`M ${el.x} ${el.y} A ${r} ${r} 0 0 1 ${el.x + r} ${el.y + r}`}
          fill="none"
          stroke={color}
          strokeWidth={1.5}
          strokeDasharray="4 3"
        />
        {/* Threshold line */}
        <line
          x1={el.x}
          y1={el.y + r}
          x2={el.x + r}
          y2={el.y + r}
          stroke="#cbd5e1"
          strokeWidth={1.5}
        />
      </g>
    );
  };

  return (
    <div className="relative w-full overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      {/* Zoom controls */}
      <div className="absolute right-3 top-3 z-10 flex items-center gap-1 rounded-xl border border-slate-200 bg-white/95 p-1 shadow-sm backdrop-blur">
        <button
          type="button"
          onClick={() => handleZoom(-0.2)}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"
          title="Уменьшить"
        >
          <ZoomOut className="h-4 w-4" />
        </button>
        <span className="min-w-[42px] text-center text-xs font-semibold text-slate-600">
          {Math.round(zoom * 100)}%
        </span>
        <button
          type="button"
          onClick={() => handleZoom(0.2)}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"
          title="Увеличить"
        >
          <ZoomIn className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={resetView}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"
          title="По размеру"
        >
          <Maximize2 className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Mode hint on mobile/desktop */}
      {mode === "editor" && activeTool !== "select" && (
        <div className="pointer-events-none absolute left-3 top-3 z-10 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white shadow">
          {activeTool === "wall"
            ? "Проведите линию для стены"
            : activeTool === "arrow"
              ? "Проведите стрелку от начала к концу"
              : "Нажмите на карту, чтобы поставить элемент"}
        </div>
      )}

      <svg
        ref={svgRef}
        viewBox={viewBox}
        onPointerDown={handleBgPointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        className="block h-[54vh] min-h-[360px] w-full max-h-[680px] select-none touch-none bg-slate-50/70"
      >
        <defs>
          <pattern
            id="club-map-grid"
            width={layout.gridSize || 20}
            height={layout.gridSize || 20}
            patternUnits="userSpaceOnUse"
          >
            <path
              d={`M ${layout.gridSize || 20} 0 L 0 0 0 ${layout.gridSize || 20}`}
              fill="none"
              stroke={mode === "editor" ? "#e2e8f0" : "#f1f5f9"}
              strokeWidth="1"
            />
          </pattern>
          <marker
            id="club-map-arrow"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#475569" />
          </marker>
          <marker
            id="club-map-arrow-selected"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#4f46e5" />
          </marker>
        </defs>

        {/* Canvas background + grid */}
        <rect
          x={-400}
          y={-400}
          width={layout.canvasWidth + 800}
          height={layout.canvasHeight + 800}
          fill="url(#club-map-grid)"
        />
        <rect
          x={0}
          y={0}
          width={layout.canvasWidth}
          height={layout.canvasHeight}
          fill="none"
          stroke="#e2e8f0"
          strokeWidth={1.5}
          strokeDasharray="6 6"
          className="pointer-events-none"
        />

        {/* Layer 1: Furniture */}
        {layout.elements
          .filter((el): el is MapFurniture => el.type === "furniture")
          .map((el) =>
            renderFurniture(
              el,
              selected?.kind === "element" && selected.id === el.id
            )
          )}

        {/* Layer 2: Walls */}
        {layout.elements
          .filter((el): el is MapWall => el.type === "wall")
          .map((el) => {
            const isSel = selected?.kind === "element" && selected.id === el.id;
            return (
              <g key={el.id}>
                {/* Thick invisible hit line */}
                <line
                  x1={el.x1}
                  y1={el.y1}
                  x2={el.x2}
                  y2={el.y2}
                  stroke="transparent"
                  strokeWidth={18}
                  onPointerDown={(e) => startDragElement(e, el)}
                  className={mode === "editor" ? "cursor-move" : ""}
                />
                <line
                  x1={el.x1}
                  y1={el.y1}
                  x2={el.x2}
                  y2={el.y2}
                  stroke={isSel ? "#4f46e5" : "#334155"}
                  strokeWidth={el.thickness || 6}
                  strokeLinecap="round"
                  className="pointer-events-none"
                />
                {mode === "editor" && isSel && (
                  <>
                    <circle
                      cx={el.x1}
                      cy={el.y1}
                      r={7}
                      fill="#ffffff"
                      stroke="#4f46e5"
                      strokeWidth={2.5}
                      onPointerDown={(e) => startDragEndpoint(e, el, "line_p1")}
                      className="cursor-grab"
                    />
                    <circle
                      cx={el.x2}
                      cy={el.y2}
                      r={7}
                      fill="#ffffff"
                      stroke="#4f46e5"
                      strokeWidth={2.5}
                      onPointerDown={(e) => startDragEndpoint(e, el, "line_p2")}
                      className="cursor-grab"
                    />
                  </>
                )}
              </g>
            );
          })}

        {/* Layer 3: Doors */}
        {layout.elements
          .filter((el): el is MapDoor => el.type === "door")
          .map((el) =>
            renderDoor(el, selected?.kind === "element" && selected.id === el.id)
          )}

        {/* Layer 4: Arrows */}
        {layout.elements
          .filter((el): el is MapArrow => el.type === "arrow")
          .map((el) => {
            const isSel = selected?.kind === "element" && selected.id === el.id;
            const mx = (el.x1 + el.x2) / 2;
            const my = (el.y1 + el.y2) / 2;
            return (
              <g key={el.id}>
                <line
                  x1={el.x1}
                  y1={el.y1}
                  x2={el.x2}
                  y2={el.y2}
                  stroke="transparent"
                  strokeWidth={18}
                  onPointerDown={(e) => startDragElement(e, el)}
                  className={mode === "editor" ? "cursor-move" : ""}
                />
                <line
                  x1={el.x1}
                  y1={el.y1}
                  x2={el.x2}
                  y2={el.y2}
                  stroke={isSel ? "#4f46e5" : "#475569"}
                  strokeWidth={2.5}
                  strokeLinecap="round"
                  markerEnd={isSel ? "url(#club-map-arrow-selected)" : "url(#club-map-arrow)"}
                  className="pointer-events-none"
                />
                {el.label && (
                  <text
                    x={mx}
                    y={my - 8}
                    textAnchor="middle"
                    fontSize={11}
                    fontWeight={600}
                    fill="#475569"
                    className="pointer-events-none select-none"
                  >
                    {el.label}
                  </text>
                )}
                {mode === "editor" && isSel && (
                  <>
                    <circle
                      cx={el.x1}
                      cy={el.y1}
                      r={6}
                      fill="#ffffff"
                      stroke="#4f46e5"
                      strokeWidth={2}
                      onPointerDown={(e) => startDragEndpoint(e, el, "line_p1")}
                      className="cursor-grab"
                    />
                    <circle
                      cx={el.x2}
                      cy={el.y2}
                      r={6}
                      fill="#ffffff"
                      stroke="#4f46e5"
                      strokeWidth={2}
                      onPointerDown={(e) => startDragEndpoint(e, el, "line_p2")}
                      className="cursor-grab"
                    />
                  </>
                )}
              </g>
            );
          })}

        {/* Layer 5: Seats */}
        {layout.seats.map((seat) => {
          const isSel = selected?.kind === "seat" && selected.id === seat.id;
          const isHi = highlightedSeatId === seat.id;
          const hm = heatmapBySeatId[seat.id];
          const colors =
            mode === "heatmap"
              ? getHeatColors(hm, metricMode, metricBounds)
              : {
                  fill: "#ffffff",
                  stroke: "#94a3b8",
                  text: "#0f172a",
                  subtext: "#64748b",
                };

          const cx = seat.x + seat.w / 2;
          const cy = seat.y + seat.h / 2;

          let valueLabel = "";
          if (mode === "heatmap" && hm && hm.daysCount > 0) {
            if (metricMode === "load") {
              valueLabel = `${Math.round(hm.loadPercent)}%`;
            } else if (metricMode === "money") {
              valueLabel = formatCompactMoney(hm.totalMoney);
            } else {
              const sign = hm.diffVsZonePercent > 0 ? "+" : "";
              valueLabel = `${sign}${Math.round(hm.diffVsZonePercent)}%`;
            }
          }

          return (
            <g
              key={seat.id}
              transform={`rotate(${seat.rotation || 0} ${cx} ${cy})`}
              onPointerDown={(e) => startDragSeat(e, seat)}
              className={mode === "editor" ? "cursor-move" : "cursor-pointer"}
            >
              <rect
                x={seat.x}
                y={seat.y}
                width={seat.w}
                height={seat.h}
                rx={8}
                fill={colors.fill}
                stroke={isSel || isHi ? "#4f46e5" : colors.stroke}
                strokeWidth={isSel || isHi ? 3 : 1.5}
              />
              <text
                x={cx}
                y={valueLabel ? cy - 2 : cy + 4}
                textAnchor="middle"
                fontSize={seat.w < 46 ? 9 : 10.5}
                fontWeight={700}
                fill={colors.text}
                className="pointer-events-none select-none"
              >
                {seat.label.length > 10 ? seat.label.slice(0, 10) : seat.label}
              </text>
              {valueLabel && (
                <text
                  x={cx}
                  y={cy + 11}
                  textAnchor="middle"
                  fontSize={seat.w < 46 ? 8.5 : 9.5}
                  fontWeight={700}
                  fill={colors.subtext}
                  className="pointer-events-none select-none"
                >
                  {valueLabel}
                </text>
              )}
            </g>
          );
        })}

        {/* Layer 6: Labels */}
        {layout.elements
          .filter((el): el is MapLabel => el.type === "label")
          .map((el) => {
            const isSel = selected?.kind === "element" && selected.id === el.id;
            return (
              <g
                key={el.id}
                onPointerDown={(e) => startDragElement(e, el)}
                className={mode === "editor" ? "cursor-move" : ""}
              >
                {isSel && (
                  <rect
                    x={el.x - 6}
                    y={el.y - (el.fontSize || 15) - 2}
                    width={Math.max(el.text.length * ((el.fontSize || 15) * 0.62) + 12, 40)}
                    height={(el.fontSize || 15) + 10}
                    rx={6}
                    fill="#eef2ff"
                    stroke="#4f46e5"
                    strokeWidth={1.5}
                  />
                )}
                <text
                  x={el.x}
                  y={el.y}
                  fontSize={el.fontSize || 15}
                  fontWeight={700}
                  fill={isSel ? "#4338ca" : "#334155"}
                  className="select-none"
                >
                  {el.text}
                </text>
              </g>
            );
          })}

        {/* Draft wall/arrow while drawing */}
        {draftLine && (
          <line
            x1={draftLine.x1}
            y1={draftLine.y1}
            x2={draftLine.x2}
            y2={draftLine.y2}
            stroke="#4f46e5"
            strokeWidth={draftLine.kind === "wall" ? 6 : 2.5}
            strokeLinecap="round"
            strokeDasharray="6 4"
            markerEnd={draftLine.kind === "arrow" ? "url(#club-map-arrow-selected)" : undefined}
            className="pointer-events-none"
          />
        )}
      </svg>

      {/* Compact heat legend in heatmap mode */}
      {mode === "heatmap" && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-white px-3 py-2 text-xs text-slate-500">
          <div className="flex items-center gap-1.5">
            <span className="font-medium text-slate-600">
              {metricMode === "zone_diff" ? "Ниже зоны" : "Холоднее"}
            </span>
            <span className="h-3 w-5 rounded bg-[#dbeafe] border border-[#60a5fa]" />
            <span className="h-3 w-5 rounded bg-[#ccfbf1] border border-[#2dd4bf]" />
            <span className="h-3 w-5 rounded bg-[#fef3c7] border border-[#fbbf24]" />
            <span className="h-3 w-5 rounded bg-[#ffedd5] border border-[#fb923c]" />
            <span className="h-3 w-5 rounded bg-[#fecdd3] border border-[#f43f5e]" />
            <span className="font-medium text-slate-600">
              {metricMode === "zone_diff" ? "Выше зоны" : "Горячее"}
            </span>
          </div>
          <span className="text-[11px] text-slate-400">
            Нажмите на место для деталей · перетаскивайте фон для обзора
          </span>
        </div>
      )}
    </div>
  );
}
