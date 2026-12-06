"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  buildBarFontFaceCss,
  formatBarPrice,
  getBarCanvasDimensions,
  getProductStockForWarehouse,
  hexToRgba,
  resolveBarBlockItems,
  resolveBarFontFamily,
  type SignageBarBlock,
  type SignageBarCatalog,
  type SignageBarConfig,
} from "@/lib/signage-bar";

type SignageBarCanvasProps = {
  config: SignageBarConfig;
  catalog: SignageBarCatalog;
  interactive?: boolean;
  selectedBlockId?: string | null;
  onSelectBlock?: (blockId: string | null) => void;
  onUpdateBlock?: (blockId: string, patch: Partial<SignageBarBlock>) => void;
  className?: string;
};

export function SignageBarCanvas({
  config,
  catalog,
  interactive = false,
  selectedBlockId = null,
  onSelectBlock,
  onUpdateBlock,
  className = "",
}: SignageBarCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(0.5);
  const { width: virtualW, height: virtualH } = getBarCanvasDimensions(
    config.orientation,
  );

  const fontFaceCss = useMemo(
    () => buildBarFontFaceCss(config.fonts),
    [config.fonts],
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateScale = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const next = Math.min(rect.width / virtualW, rect.height / virtualH);
      setScale(next);
    };

    updateScale();
    const ro = new ResizeObserver(updateScale);
    ro.observe(el);
    return () => ro.disconnect();
  }, [virtualW, virtualH]);

  const startDrag = (
    e: React.PointerEvent,
    block: SignageBarBlock,
    mode: "move" | "resize",
  ) => {
    if (!interactive || !onUpdateBlock) return;
    e.stopPropagation();
    e.preventDefault();
    onSelectBlock?.(block.id);

    const startX = e.clientX;
    const startY = e.clientY;
    const origX = block.x;
    const origY = block.y;
    const origW = block.w;
    const origH = block.h;
    const safeScale = Math.max(0.05, scale);

    const handleMove = (ev: PointerEvent) => {
      const dx = Math.round((ev.clientX - startX) / safeScale);
      const dy = Math.round((ev.clientY - startY) / safeScale);

      if (mode === "move") {
        const nextX = Math.max(-origW + 60, Math.min(virtualW - 60, origX + dx));
        const nextY = Math.max(-origH + 40, Math.min(virtualH - 40, origY + dy));
        onUpdateBlock(block.id, { x: nextX, y: nextY });
      } else {
        const nextW = Math.max(100, Math.min(virtualW - origX, origW + dx));
        const nextH = Math.max(48, Math.min(virtualH - origY, origH + dy));
        onUpdateBlock(block.id, { w: nextW, h: nextH });
      }
    };

    const handleUp = () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
  };

  const sortedBlocks = useMemo(
    () => [...config.blocks].sort((a, b) => a.zIndex - b.zIndex),
    [config.blocks],
  );

  return (
    <div
      ref={containerRef}
      className={`relative flex items-center justify-center overflow-hidden select-none ${className}`}
      style={{ backgroundColor: "#05070C" }}
      onPointerDown={() => {
        if (interactive) onSelectBlock?.(null);
      }}
    >
      {fontFaceCss ? <style dangerouslySetInnerHTML={{ __html: fontFaceCss }} /> : null}

      <div
        style={{
          width: virtualW * scale,
          height: virtualH * scale,
          position: "relative",
          flexShrink: 0,
        }}
      >
        <div
          style={{
            width: virtualW,
            height: virtualH,
            transform: `scale(${scale})`,
            transformOrigin: "top left",
            position: "relative",
            overflow: "hidden",
            backgroundColor: config.backgroundColor,
          }}
        >
          {config.backgroundImageUrl ? (
            <img
              src={config.backgroundImageUrl}
              alt=""
              draggable={false}
              style={{
                position: "absolute",
                inset: 0,
                width: "100%",
                height: "100%",
                objectFit: config.backgroundFit,
                pointerEvents: "none",
              }}
            />
          ) : null}

          {sortedBlocks.map((block) => (
            <BarBlockLayer
              key={block.id}
              block={block}
              config={config}
              catalog={catalog}
              interactive={interactive}
              selected={interactive && selectedBlockId === block.id}
              onPointerDownMove={(e) => startDrag(e, block, "move")}
              onPointerDownResize={(e) => startDrag(e, block, "resize")}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function BarBlockLayer({
  block,
  config,
  catalog,
  interactive,
  selected,
  onPointerDownMove,
  onPointerDownResize,
}: {
  block: SignageBarBlock;
  config: SignageBarConfig;
  catalog: SignageBarCatalog;
  interactive: boolean;
  selected: boolean;
  onPointerDownMove: (e: React.PointerEvent) => void;
  onPointerDownResize: (e: React.PointerEvent) => void;
}) {
  const fontFamily = resolveBarFontFamily(block.fontId, config.fonts);
  const textShadow = block.textShadow
    ? "0 2px 10px rgba(0, 0, 0, 0.65)"
    : "none";
  const background =
    block.backdropColor && block.backdropOpacity > 0
      ? hexToRgba(block.backdropColor, block.backdropOpacity)
      : "transparent";

  const baseTextStyle: React.CSSProperties = {
    fontFamily,
    fontSize: `${block.fontSize}px`,
    fontWeight: block.fontWeight,
    color: block.color,
    textAlign: block.align,
    textTransform: block.uppercase ? "uppercase" : "none",
    letterSpacing: `${block.letterSpacing}px`,
    lineHeight: block.lineHeight,
    textShadow,
  };

  let hiddenOnTv = false;
  let content: React.ReactNode = null;

  if (block.type === "text") {
    content = (
      <div
        style={{
          ...baseTextStyle,
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent:
            block.align === "center"
              ? "center"
              : block.align === "right"
                ? "flex-end"
                : "flex-start",
          whiteSpace: "pre-wrap",
          wordBreak: "break-word",
        }}
      >
        {block.text || (interactive ? "Введите текст..." : "")}
      </div>
    );
  } else if (block.type === "product_price") {
    const product =
      block.productId !== null
        ? catalog.products.find((p) => p.id === block.productId) ?? null
        : null;

    if (!product) {
      hiddenOnTv = true;
      content = interactive ? (
        <div
          style={{
            ...baseTextStyle,
            opacity: 0.55,
            fontSize: `${Math.min(block.fontSize, 30)}px`,
          }}
        >
          Выберите товар в настройках →
        </div>
      ) : null;
    } else {
      const stock = getProductStockForWarehouse(product, block.warehouseId);
      const inStock = stock >= Math.max(1, block.minStock || 1);
      if (block.onlyInStock && !inStock && block.outOfStockMode === "hide") {
        hiddenOnTv = true;
      }
      const dimmed = block.onlyInStock && !inStock && block.outOfStockMode === "dim";
      const priceStr = formatBarPrice(product.sellingPrice, block.currency);

      content = (
        <div
          style={{
            ...baseTextStyle,
            width: "100%",
            height: "100%",
            display: "flex",
            alignItems: "center",
            justifyContent:
              block.align === "center"
                ? "center"
                : block.align === "right"
                  ? "flex-end"
                  : "flex-start",
            gap: "18px",
            opacity: dimmed ? 0.35 : hiddenOnTv ? 0.4 : 1,
          }}
        >
          {block.displayMode !== "price_only" ? (
            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {product.name}
            </span>
          ) : null}
          {block.displayMode !== "name_only" ? (
            <span style={{ color: block.priceColor, whiteSpace: "nowrap" }}>
              {priceStr}
            </span>
          ) : null}
        </div>
      );
    }
  } else {
    // category_list
    const items = resolveBarBlockItems(block, catalog.products);
    if (items.length === 0 && !block.showHeader) {
      hiddenOnTv = true;
    }

    content = (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        }}
      >
        {block.showHeader && block.headerText ? (
          <div
            style={{
              fontFamily,
              fontSize: `${block.headerFontSize}px`,
              fontWeight: "800",
              color: block.headerColor,
              textAlign: block.align,
              textTransform: block.uppercase ? "uppercase" : "none",
              letterSpacing: `${block.letterSpacing}px`,
              textShadow,
              marginBottom: `${Math.max(12, block.rowGap)}px`,
              lineHeight: 1.15,
              flexShrink: 0,
            }}
          >
            {block.headerText}
          </div>
        ) : null}

        {items.length === 0 ? (
          interactive ? (
            <div style={{ ...baseTextStyle, opacity: 0.5, fontSize: "26px" }}>
              Нет товаров в наличии по выбранным фильтрам
            </div>
          ) : null
        ) : (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: `${block.rowGap}px`,
              overflow: "hidden",
            }}
          >
            {items.map(({ product, inStock }) => (
              <div
                key={product.id}
                style={{
                  ...baseTextStyle,
                  display: "flex",
                  alignItems: "baseline",
                  justifyContent: "space-between",
                  gap: "16px",
                  opacity: inStock ? 1 : 0.35,
                }}
              >
                <span
                  style={{
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                    flexShrink: 1,
                  }}
                >
                  {product.name}
                </span>
                {block.showDots ? (
                  <span
                    style={{
                      flex: "1 1 24px",
                      minWidth: "20px",
                      borderBottom: `2px dotted ${hexToRgba(block.color, 35)}`,
                      transform: "translateY(-0.22em)",
                    }}
                  />
                ) : null}
                <span
                  style={{
                    color: block.priceColor,
                    whiteSpace: "nowrap",
                    flexShrink: 0,
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  {formatBarPrice(product.sellingPrice, block.currency)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (!interactive && hiddenOnTv) {
    return null;
  }

  return (
    <div
      onPointerDown={interactive ? onPointerDownMove : undefined}
      style={{
        position: "absolute",
        left: `${block.x}px`,
        top: `${block.y}px`,
        width: `${block.w}px`,
        height: `${block.h}px`,
        zIndex: block.zIndex,
        background,
        borderRadius: `${block.backdropRadius}px`,
        padding: `${block.padding}px`,
        boxSizing: "border-box",
        cursor: interactive ? "move" : "default",
        outline: selected
          ? "4px solid #3B82F6"
          : interactive
            ? "2px dashed rgba(255,255,255,0.28)"
            : "none",
        outlineOffset: "2px",
      }}
    >
      {content}

      {interactive && hiddenOnTv ? (
        <div
          style={{
            position: "absolute",
            top: "6px",
            right: "8px",
            background: "rgba(239,68,68,0.88)",
            color: "#fff",
            fontSize: "16px",
            fontWeight: 700,
            padding: "2px 10px",
            borderRadius: "8px",
            pointerEvents: "none",
          }}
        >
          Скрыт на ТВ (нет остатка)
        </div>
      ) : null}

      {selected ? (
        <div
          onPointerDown={onPointerDownResize}
          title="Изменить размер"
          style={{
            position: "absolute",
            right: "-10px",
            bottom: "-10px",
            width: "24px",
            height: "24px",
            borderRadius: "6px",
            background: "#3B82F6",
            border: "3px solid #FFFFFF",
            cursor: "nwse-resize",
            zIndex: 50,
          }}
        />
      ) : null}
    </div>
  );
}
