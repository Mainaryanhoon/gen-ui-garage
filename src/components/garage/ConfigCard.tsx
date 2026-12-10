"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Check, ChevronRight, Ruler, UserRound } from "lucide-react";
import { RiderFitOverlay } from "@/components/garage/RiderFitOverlay";
import { formatInr } from "@/lib/catalogue/builders";
import { Accessory, ConfigCardProps, ThemeConfig } from "@/lib/schemas/garage";

interface Props {
  data: ConfigCardProps;
  theme: ThemeConfig;
  riderHeight: string;
  compact?: boolean;
  onSelectVariant: (variantId: string) => void;
  onToggleAccessory: (accessoryId: string) => void;
  onOpenCalculator: () => void;
  onOpenBooking: () => void;
  onOpenComparison: () => void;
}

type FitmentZone = "seat" | "cockpit" | "engine" | "luggage";

const ZONE_LAYOUT: Record<FitmentZone, { left: string; top: string; label: string }> = {
  seat: { left: "48%", top: "42%", label: "Seat" },
  cockpit: { left: "32%", top: "28%", label: "Cockpit" },
  engine: { left: "40%", top: "64%", label: "Engine" },
  luggage: { left: "68%", top: "46%", label: "Luggage" },
};

function accessoryZone(acc: Pick<Accessory, "id" | "name">): FitmentZone {
  const n = `${acc.name} ${acc.id}`.toLowerCase();
  if (n.includes("seat")) return "seat";
  if (n.includes("screen") || n.includes("flyscreen") || n.includes("hand") || n.includes("mirror") || n.includes("cowl")) {
    return "cockpit";
  }
  if (n.includes("engine") || n.includes("radiator") || n.includes("sump") || (n.includes("guard") && !n.includes("hand"))) {
    return "engine";
  }
  return "luggage";
}

function studioFinishFilter(hex: string): string {
  const { r, g, b } = hexToRgb(hex);
  const hue = Math.round((Math.atan2(Math.sqrt(3) * (g - b), 2 * r - g - b) * 180) / Math.PI);
  const max = Math.max(r, g, b) / 255;
  const min = Math.min(r, g, b) / 255;
  const sat = 0.7 + (max - min);
  const bright = 0.68 + ((r + g + b) / 765) * 0.5;
  return `sepia(0.42) saturate(${sat.toFixed(2)}) hue-rotate(${hue}deg) brightness(${bright.toFixed(2)}) contrast(1.08)`;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const raw = hex.replace("#", "");
  const normalized =
    raw.length === 3
      ? raw
          .split("")
          .map((c) => c + c)
          .join("")
      : raw;
  const n = Number.parseInt(normalized, 16);
  if (!Number.isFinite(n)) return { r: 212, g: 175, b: 55 };
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export function ConfigCard({
  data,
  theme,
  riderHeight,
  compact = false,
  onSelectVariant,
  onToggleAccessory,
  onOpenCalculator,
  onOpenBooking,
  onOpenComparison,
}: Props) {
  const { bike, selectedVariant, compatibleAccessories, selectedAccessoryIds, breakdown } = data;
  const headroom = data.budgetOnRoadInr - breakdown.totalOnRoadInr;
  const [showRiderFit, setShowRiderFit] = useState(false);
  const [priceFlash, setPriceFlash] = useState<string | null>(null);
  const prevTotal = useRef(breakdown.totalOnRoadInr);
  const lowSeatActive = selectedAccessoryIds.some((id) => id.includes("low"));
  const seatHeightMm = lowSeatActive ? bike.min_seat_height_mm : bike.std_seat_height_mm;
  const activeGma = compatibleAccessories.filter((a) => selectedAccessoryIds.includes(a.id));
  const glow = useMemo(() => hexToRgb(selectedVariant.hex), [selectedVariant.hex]);
  const studioGlow = `radial-gradient(ellipse at 58% 48%, rgba(${glow.r},${glow.g},${glow.b},0.42) 0%, rgba(14,14,14,0.92) 54%, rgba(10,10,10,1) 100%)`;
  const paintFilter = useMemo(() => studioFinishFilter(selectedVariant.hex), [selectedVariant.hex]);

  useEffect(() => {
    const delta = breakdown.totalOnRoadInr - prevTotal.current;
    if (delta !== 0) {
      const sign = delta > 0 ? "+" : "−";
      setPriceFlash(`${sign}${formatInr(Math.abs(delta))}`);
      const t = window.setTimeout(() => setPriceFlash(null), 1400);
      prevTotal.current = breakdown.totalOnRoadInr;
      return () => window.clearTimeout(t);
    }
    prevTotal.current = breakdown.totalOnRoadInr;
  }, [breakdown.totalOnRoadInr]);

  const zoneAccessories = (zone: FitmentZone) =>
    compatibleAccessories.filter((acc) => accessoryZone(acc) === zone);
  const zoneActive = (zone: FitmentZone) =>
    zoneAccessories(zone).some((acc) => selectedAccessoryIds.includes(acc.id));

  function toggleZone(zone: FitmentZone) {
    const group = zoneAccessories(zone);
    if (group.length === 0) return;
    const anyOn = group.some((acc) => selectedAccessoryIds.includes(acc.id));
    if (anyOn) {
      const on = group.find((acc) => selectedAccessoryIds.includes(acc.id));
      if (on) onToggleAccessory(on.id);
      return;
    }
    onToggleAccessory(group[0].id);
  }

  return (
    <section aria-labelledby="config-heading" className="w-full">
      <div className={`grid grid-cols-1 lg:grid-cols-12 ${compact ? "gap-3.5" : "gap-6"}`}>
        {/* Left: Studio Motorcycle Spotlight & Colour Swatches */}
        <div className="lg:col-span-7 flex flex-col justify-between border border-[#292929] bg-[#111111]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#272727] bg-[#151515] px-5 py-3.5">
            <div>
              <p className="re-eyebrow text-[#c2aa67]">
                {bike.category} · {bike.engine_cc}cc · {bike.power_ps} PS / {bike.torque_nm} Nm
              </p>
              <h2
                id="config-heading"
                className={`mt-1 font-display font-semibold tracking-tight text-[#f1f0ed] ${
                  compact ? "text-xl" : "text-3xl sm:text-[34px]"
                }`}
              >
                {bike.name} — {selectedVariant.name}
              </h2>
            </div>

            <button
              type="button"
              onClick={onOpenComparison}
              className="border border-[#c2aa67] bg-[#35332d] px-3 py-1.5 text-[11px] font-bold uppercase tracking-widest text-[#c2aa67] hover:bg-[#c2aa67] hover:text-[#111111] transition-colors cursor-pointer"
            >
              Switch Model
            </button>
          </div>

          {/* Studio spotlight stage */}
          <div
            className={`re-studio-glow relative flex items-center justify-center overflow-hidden ${
              compact ? "min-h-[240px] p-4" : "min-h-[290px] sm:min-h-[340px] p-6"
            }`}
            style={{ background: studioGlow }}
          >
            <span
              className="pointer-events-none absolute left-[12%] top-[10%] z-0 font-sans text-[clamp(40px,6vw,82px)] font-extrabold leading-none tracking-tight text-[#181818] whitespace-nowrap"
              aria-hidden="true"
            >
              {bike.name.toUpperCase()}
            </span>
            <div className="absolute left-4 top-4 z-10 flex flex-wrap gap-1.5">
              <span className="border border-[#c2aa67]/60 bg-[#0c0c0c]/85 px-2 py-1 font-mono text-[10px] text-[#e5e5e5]">
                Seat Height{" "}
                {lowSeatActive
                  ? `${bike.std_seat_height_mm}mm → ${seatHeightMm}mm Low Seat Fit`
                  : `${seatHeightMm}mm`}
              </span>
              <span className="border border-[#c2aa67]/60 bg-[#0c0c0c]/85 px-2 py-1 font-mono text-[10px] text-[#e5e5e5]">
                Ground Clearance {bike.ground_clearance_mm}mm
              </span>
              {activeGma.slice(0, 3).map((acc) => (
                <span
                  key={acc.id}
                  className="border border-[#3a3528] bg-[#0c0c0c]/85 px-2 py-1 text-[10px] text-[#c2aa67]"
                >
                  {acc.name}
                </span>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setShowRiderFit((v) => !v)}
              aria-pressed={showRiderFit}
              className="absolute right-4 top-4 z-20 inline-flex items-center gap-1.5 border border-[#c2aa67] bg-[#0c0c0c]/90 px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-widest text-[#c2aa67] hover:bg-[#c2aa67] hover:text-[#0c0c0c] transition-colors cursor-pointer"
            >
              <UserRound className="h-3 w-3" aria-hidden="true" />
              Check Rider Fit
            </button>
            <div className="relative z-[1] transition-all duration-300">
              <img
                key={selectedVariant.id}
                src={selectedVariant.image_url}
                alt={`${bike.name} in ${selectedVariant.name}`}
                className="max-h-[280px] w-auto object-contain drop-shadow-[0_24px_48px_rgba(0,0,0,0.9)] transition-all duration-300"
                style={{ filter: paintFilter }}
              />
              <div
                className="pointer-events-none absolute inset-0 mix-blend-color opacity-40 transition-colors duration-300"
                style={{ backgroundColor: selectedVariant.hex }}
                aria-hidden="true"
              />
            </div>
            {(Object.keys(ZONE_LAYOUT) as FitmentZone[]).map((zone) => {
              const layout = ZONE_LAYOUT[zone];
              const active = zoneActive(zone);
              const group = zoneAccessories(zone);
              if (group.length === 0) return null;
              return (
                <button
                  key={zone}
                  type="button"
                  aria-pressed={active}
                  aria-label={`${layout.label} fitment`}
                  onClick={() => toggleZone(zone)}
                  className={`absolute z-20 -translate-x-1/2 -translate-y-1/2 cursor-pointer transition-all duration-300 ${
                    active ? "scale-110" : "scale-100 opacity-80 hover:opacity-100"
                  }`}
                  style={{ left: layout.left, top: layout.top }}
                >
                  <span
                    className={`block h-3.5 w-3.5 rounded-full border-2 ${
                      active
                        ? "border-[#c2aa67] bg-[#c2aa67] shadow-[0_0_14px_rgba(194,170,103,0.9)]"
                        : "border-[#c2aa67] bg-[#111]/80"
                    }`}
                  />
                  <span className="mt-1 block whitespace-nowrap bg-[#111]/85 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-[#c2aa67]">
                    {layout.label}
                    {zone === "seat" && active ? ` ${bike.std_seat_height_mm}→${seatHeightMm}mm` : ""}
                  </span>
                </button>
              );
            })}
            {priceFlash && (
              <div
                className="absolute right-4 bottom-12 z-30 border border-[#c2aa67] bg-[#111]/90 px-3 py-1 font-mono text-sm text-[#c2aa67]"
                role="status"
              >
                {priceFlash} on-road
              </div>
            )}
            {showRiderFit && (
              <RiderFitOverlay
                riderHeight={riderHeight}
                seatHeightMm={seatHeightMm}
                lowSeatActive={lowSeatActive}
              />
            )}
            <div className="absolute bottom-3 left-5 z-10 flex items-center gap-2 border border-[#c2aa67]/50 bg-[#0c0c0c]/90 px-3 py-1.5 text-xs text-[#c8c0a0]">
              <Ruler className="h-3.5 w-3.5 text-[#c2aa67]" aria-hidden="true" />
              <span>{data.ergonomicsNote}</span>
            </div>
          </div>

          {/* Colourway selector */}
          <div className="border-t border-[#272727] bg-[#0f0f0f] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="re-eyebrow text-[#888680]">
                Choose your colour ({bike.variants.length})
              </span>
              <span className="font-mono text-xs text-[#d8d7d3]">
                {selectedVariant.name} · Ex-showroom {breakdown.city}: {formatInr(selectedVariant.ex_showroom_inr)}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {bike.variants.map((variant) => {
                const active = variant.id === selectedVariant.id;
                return (
                  <button
                    key={variant.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onSelectVariant(variant.id)}
                    className={`flex min-h-14 items-center gap-2 border px-3 py-2 text-left text-[9px] uppercase tracking-[0.04em] transition-all duration-150 cursor-pointer ${
                      active
                        ? "border-[#c2aa67] bg-[#35332d] text-[#e4e3df]"
                        : "border-[#393939] bg-[#292929] text-[#e4e3df] hover:border-[#52525b]"
                    }`}
                  >
                    <span
                      className="re-swatch"
                      style={{ backgroundColor: variant.hex }}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{variant.name}</span>
                      <span className="block font-mono text-[10px] normal-case tracking-normal text-[#aaa9a5]">
                        {formatInr(variant.ex_showroom_inr)}
                      </span>
                    </span>
                    {active ? <Check className="h-3.5 w-3.5 shrink-0 text-[#c2aa67]" aria-hidden="true" /> : null}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: Genuine Accessories & Live Mumbai On-Road Breakdown */}
        <div className="lg:col-span-5 flex flex-col justify-between border border-[#292929] bg-[#111111]">
          <div className="border-b border-[#272727] bg-[#151515] px-5 py-3.5 flex items-center justify-between">
            <div>
              <h3 className="font-serif text-xl font-normal tracking-tight text-[#f1f0ed]">
                Genuine Accessories
              </h3>
              <p className="text-xs text-[#a3a3a3]">
                Compatible with {bike.name} · Tap to add or remove
              </p>
            </div>
            <span className="font-mono text-[11px] text-[#c2aa67]">
              {selectedAccessoryIds.length} fitted
            </span>
          </div>

          {/* Scrollable accessory list */}
          <div className="flex-1 divide-y divide-[#1e1e1e] overflow-y-auto max-h-[320px]">
            {compatibleAccessories.map((acc) => {
              const checked = selectedAccessoryIds.includes(acc.id);
              const isShortRider = acc.functional_tags.includes("ergonomics_short_rider");
              return (
                <button
                  key={acc.id}
                  type="button"
                  aria-pressed={checked}
                  onClick={() => onToggleAccessory(acc.id)}
                  className={`flex w-full items-center gap-3 px-4 py-3 text-left transition-colors cursor-pointer ${
                    checked ? "bg-[#1c1912]" : "hover:bg-[#161616]"
                  }`}
                >
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center border transition-colors ${
                      checked
                        ? "border-[#c2aa67] bg-[#c2aa67] text-[#0c0c0c]"
                        : "border-[#52525b] bg-transparent text-transparent"
                    }`}
                    aria-hidden="true"
                  >
                    <Check className="h-3.5 w-3.5 stroke-[3]" />
                  </span>

                  {acc.image_url ? (
                    <img
                      src={acc.image_url}
                      alt=""
                      className="h-10 w-12 shrink-0 border border-[#2a2a2a] bg-[#0c0c0c] object-cover"
                    />
                  ) : null}

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-xs font-semibold text-[#f0f0f0]">
                        {acc.name}
                      </span>
                      {isShortRider && (
                        <span className="shrink-0 border border-[#c2aa67] bg-[#35332d] px-1.5 py-0.5 text-[9px] font-black uppercase tracking-widest text-[#c2aa67]">
                          Fit Pick
                        </span>
                      )}
                    </div>
                    <span className="block font-mono text-[11px] text-[#737373]">
                      SKU {acc.sku}
                    </span>
                  </div>

                  <span className="shrink-0 font-mono text-xs font-semibold text-[#f5f5f5]">
                    +{formatInr(acc.price_inr)}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Live Mumbai On-Road Breakdown */}
          <div className="border-t border-[#2a2a2a] bg-[#0d0d0d] p-5 space-y-3">
            <dl className="space-y-1.5 text-xs">
              <div className="flex justify-between text-[#b3b3b3]">
                <dt>Ex-Showroom ({breakdown.city})</dt>
                <dd className="font-mono text-[#e5e5e5]">{formatInr(breakdown.exShowroomInr)}</dd>
              </div>
              <div className="flex justify-between text-[#b3b3b3]">
                <dt>{breakdown.city} RTO Registration</dt>
                <dd className="font-mono text-[#e5e5e5]">{formatInr(breakdown.rtoInr)}</dd>
              </div>
              <div className="flex justify-between text-[#b3b3b3]">
                <dt>Insurance + Handling</dt>
                <dd className="font-mono text-[#e5e5e5]">
                  {formatInr(breakdown.insuranceInr + breakdown.handlingInr)}
                </dd>
              </div>
              <div className="flex justify-between text-[#b3b3b3]">
                <dt>Selected Accessories ({selectedAccessoryIds.length})</dt>
                <dd className="font-mono text-[#c2aa67]">{formatInr(breakdown.accessoriesInr)}</dd>
              </div>
              <div className="flex items-baseline justify-between border-t border-[#2a2a2a] pt-2.5">
                <dt className="font-serif text-base tracking-tight text-[#f3f3f0]">
                  Total On-Road ({breakdown.city})
                </dt>
                <dd className="font-mono text-2xl font-bold text-[#f5f5f5]">
                  {formatInr(breakdown.totalOnRoadInr)}
                </dd>
              </div>
            </dl>

            {/* Budget status */}
            <div
              className={`flex items-center justify-between border px-3 py-2 text-xs ${
                data.withinBudget
                  ? "border-emerald-500/40 bg-emerald-950/35 text-emerald-300"
                  : "border-amber-500/40 bg-amber-950/35 text-amber-300"
              }`}
            >
              <span className="inline-flex items-center gap-1.5 font-semibold">
                {data.withinBudget ? (
                  <>
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    Within {formatInr(data.budgetOnRoadInr)} budget
                  </>
                ) : (
                  <>
                    <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                    Over {formatInr(data.budgetOnRoadInr)} budget
                  </>
                )}
              </span>
              <span className="font-mono font-bold">
                {data.withinBudget
                  ? `${formatInr(headroom)} headroom`
                  : `+${formatInr(Math.abs(headroom))}`}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={onOpenCalculator}
                className="border border-[#c2aa67] bg-[#35332d] px-3 py-2.5 text-[11px] font-black uppercase tracking-widest text-[#c2aa67] hover:bg-[#c2aa67] hover:text-[#111111] transition-colors cursor-pointer"
              >
                {theme.copy.financeCta}
              </button>
              <button
                type="button"
                onClick={onOpenBooking}
                className="inline-flex items-center justify-center gap-1.5 bg-[#d52820] px-3 py-2.5 text-[11px] font-black uppercase tracking-widest text-white hover:bg-[#b9221b] transition-colors cursor-pointer"
              >
                <span>{theme.copy.bookCta}</span>
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
