"use client";

import React, { useEffect, useState } from "react";

export interface StudioInspectVariant {
  id: string;
  name: string;
  hex: string;
  imageUrl: string;
}

interface StudioInspectModalProps {
  open: boolean;
  onClose: () => void;
  modelName: string;
  variantName: string;
  imageUrl: string;
  onRoadPriceLabel?: string;
  variants?: StudioInspectVariant[];
  onSelectVariant?: (variantId: string) => void;
  children?: React.ReactNode;
}

export function StudioInspectModal({
  open,
  onClose,
  modelName,
  variantName,
  imageUrl,
  onRoadPriceLabel,
  variants = [],
  onSelectVariant,
  children,
}: StudioInspectModalProps) {
  const [zoom, setZoom] = useState<1 | 1.5 | 2>(1);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });

  useEffect(() => {
    if (!open) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset zoom/tilt when opening new asset
    setZoom(1);
    setTilt({ rx: 0, ry: 0 });
  }, [open, imageUrl]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({
      rx: Number((-ny * 8).toFixed(2)),
      ry: Number((nx * 10).toFixed(2)),
    });
  };

  return (
    <div
      data-testid="studio-inspect-modal"
      className="fixed inset-0 z-[80] flex flex-col bg-[#08080a]/95 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-2.5 sm:px-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-3">
          <span className="rounded border border-amber-400/40 bg-amber-400/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-amber-300">
            Studio View · 360° / GLB Ready
          </span>
          <h3 className="truncate text-sm font-semibold text-white">
            {modelName}{" "}
            <span className="text-neutral-400">· {variantName}</span>
          </h3>
          {onRoadPriceLabel && (
            <span className="text-xs text-neutral-300">{onRoadPriceLabel}</span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {([1, 1.5, 2] as const).map((level) => (
            <button
              key={level}
              type="button"
              onClick={() => setZoom(level)}
              className={`rounded border px-2 py-1 text-[11px] font-medium transition ${
                zoom === level
                  ? "border-amber-400 bg-amber-400/20 text-amber-200"
                  : "border-white/15 text-neutral-400 hover:border-white/30 hover:text-white"
              }`}
            >
              {level}×
            </button>
          ))}
          <button
            type="button"
            onClick={onClose}
            className="ml-1 rounded border border-white/15 px-2.5 py-1 text-xs text-neutral-300 hover:border-white/40 hover:text-white"
          >
            ✕ ESC
          </button>
        </div>
      </div>

      <div
        className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden p-3 sm:p-6 [perspective:1200px]"
        onClick={(e) => e.stopPropagation()}
        onPointerMove={handlePointerMove}
        onPointerLeave={() => setTilt({ rx: 0, ry: 0 })}
      >
        <div
          className="relative h-full w-full max-w-[min(96vw,1400px)] transition-transform duration-200 ease-out"
          style={{
            transform: `scale(${zoom}) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
          }}
        >
          <img
            src={imageUrl}
            alt={`${modelName} ${variantName}`}
            className="mx-auto h-full max-h-[min(78vh,820px)] w-auto object-contain drop-shadow-[0_24px_40px_rgba(0,0,0,0.85)]"
          />
          {children}
        </div>
      </div>

      {variants.length > 0 && onSelectVariant && (
        <div
          className="flex shrink-0 flex-wrap items-center justify-center gap-2 border-t border-white/10 px-4 py-2.5 sm:px-5"
          onClick={(e) => e.stopPropagation()}
        >
          {variants.map((v) => (
            <button
              key={v.id}
              type="button"
              onClick={() => onSelectVariant(v.id)}
              className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] transition ${
                v.name === variantName
                  ? "border-amber-400 bg-amber-400/15 text-amber-200"
                  : "border-white/15 text-neutral-400 hover:border-white/35 hover:text-white"
              }`}
            >
              <span
                className="h-2.5 w-2.5 rounded-full border border-white/30"
                style={{ backgroundColor: v.hex }}
              />
              {v.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}