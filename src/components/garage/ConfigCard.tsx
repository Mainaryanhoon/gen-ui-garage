"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Box, Check, ChevronRight, Ruler, UserRound } from "lucide-react";
import { RiderFitOverlay } from "@/components/garage/RiderFitOverlay";
import { StudioInspectModal } from "@/components/garage/StudioInspectModal";
import { formatInr } from "@/lib/catalogue/builders";
import {
  HotspotZone,
  getZoneCoord,
  inferHotspotZone,
} from "@/lib/catalogue/accessoryHotspots";
import { Accessory, ConfigCardProps, ThemeConfig } from "@/lib/schemas/garage";

interface Props {
  data: ConfigCardProps;
  theme: ThemeConfig;
  riderHeight: string;
  compact?: boolean;
  wide?: boolean;
  onSelectVariant: (variantId: string) => void;
  onToggleAccessory: (accessoryId: string) => void;
  onOpenCalculator: () => void;
  onOpenBooking: () => void;
  onOpenComparison: () => void;
}

function accessoryZone(acc: Pick<Accessory, "id" | "name">): HotspotZone {
  return inferHotspotZone(acc.name, acc.id);
}

export function ConfigCard({
  data,
  theme,
  riderHeight,
  compact = false,
  wide = false,
  onSelectVariant,
  onToggleAccessory,
  onOpenCalculator,
  onOpenBooking,
  onOpenComparison,
}: Props) {
  const { bike, selectedVariant, compatibleAccessories, selectedAccessoryIds, breakdown } = data;
  const headroom = data.budgetOnRoadInr - breakdown.totalOnRoadInr;
  const [showRiderFit, setShowRiderFit] = useState(false);
  const [studioOpen, setStudioOpen] = useState(false);
  const [hoveredAccessoryId, setHoveredAccessoryId] = useState<string | null>(null);
  const [priceFlash, setPriceFlash] = useState<string | null>(null);
  const prevTotal = useRef(breakdown.totalOnRoadInr);
  const lowSeatActive = selectedAccessoryIds.some((id) => id.includes("low"));
  const seatHeightMm = lowSeatActive ? bike.min_seat_height_mm : bike.std_seat_height_mm;
  const effectiveSeatMm = seatHeightMm;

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

  const zoneAccessories = (zone: HotspotZone) =>
    compatibleAccessories.filter((acc) => accessoryZone(acc) === zone);

  const activeZones = (Object.keys(
    {
      cockpit: true,
      seating: true,
      luggage: true,
      protection: true,
      footControls: true,
      exhaust: true,
    } satisfies Record<HotspotZone, true>
  ) as HotspotZone[])
    .map((zone) => {
      const accessoryIds = zoneAccessories(zone).map((a) => a.id);
      const isSelected = accessoryIds.some((id) => selectedAccessoryIds.includes(id));
      const isHovered =
        hoveredAccessoryId !== null && accessoryIds.includes(hoveredAccessoryId);
      return { zone, accessoryIds, isSelected, isHovered };
    })
    .filter((row) => row.isSelected || row.isHovered);

  function toggleZone(zone: HotspotZone) {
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

  const fittedAccessories = compatibleAccessories.filter((acc) =>
    selectedAccessoryIds.includes(acc.id)
  );

  const studioVariants = bike.variants.map((v) => ({
    id: v.id,
    name: v.name,
    hex: v.hex,
    imageUrl: v.image_url || bike.hero_image_url,
  }));

  const fittedByZone = useMemo(() => {
    const map = new Map<
      ReturnType<typeof accessoryZone>,
      typeof compatibleAccessories
    >();
    for (const acc of fittedAccessories) {
      const zone = accessoryZone(acc);
      const list = map.get(zone) ?? [];
      list.push(acc);
      map.set(zone, list);
    }
    return map;
  }, [fittedAccessories, compatibleAccessories]);

  return (
    <section aria-labelledby="config-heading" className="w-full min-h-0">
      <div
        className={`grid grid-cols-1 ${wide ? "xl:grid-cols-12" : "lg:grid-cols-12"} ${
          compact ? "gap-3.5" : wide ? "gap-4 lg:gap-5" : "gap-6"
        }`}
      >
        {/* Left: Studio Motorcycle Spotlight & Colour Swatches */}
        <div
          className={`flex flex-col justify-between border border-[#292929] bg-[#111111] ${
            wide ? "xl:col-span-8" : "lg:col-span-7"
          }`}
        >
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

          <div
            data-testid="config-telemetry-bar"
            className="mx-5 mt-4 mb-3 flex flex-wrap items-center justify-between gap-2"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span
                data-testid="badge-seat-height"
                className="rounded border border-[#353535] bg-[#141414] px-2.5 py-1 text-[11px] font-medium text-[#e5e5e5]"
              >
                Seat Height:{" "}
                <strong className="text-[#c2aa67]">
                  {lowSeatActive
                    ? `${bike.std_seat_height_mm}→${effectiveSeatMm}mm`
                    : `${effectiveSeatMm}mm`}
                </strong>
              </span>
              <span
                data-testid="badge-clearance"
                className="rounded border border-[#353535] bg-[#141414] px-2.5 py-1 text-[11px] font-medium text-[#e5e5e5]"
              >
                Ground Clearance: {bike.ground_clearance_mm}mm
              </span>
              <span
                data-testid="badge-fitted-count"
                className="rounded border border-[#353535] bg-[#141414] px-2.5 py-1 text-[11px] font-medium text-[#e5e5e5]"
              >
                {selectedAccessoryIds.length} GMA Fitted
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="open-studio-3d"
                onClick={() => setStudioOpen(true)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-[#353535] bg-[#141414] px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#e5e5e5] transition hover:border-amber-500/50 hover:text-amber-200"
              >
                <Box className="h-3.5 w-3.5" aria-hidden="true" />
                View in 3D
              </button>
              <button
                type="button"
                data-testid="toggle-rider-fit"
                onClick={() => setShowRiderFit((v) => !v)}
                aria-pressed={showRiderFit}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded border px-3 py-1 text-[11px] font-semibold uppercase tracking-wider transition ${
                  showRiderFit
                    ? "border-[#c2aa67] bg-[#c2aa67]/15 text-[#c2aa67]"
                    : "border-[#353535] bg-[#141414] text-[#e5e5e5] hover:border-[#52525b]"
                }`}
              >
                <UserRound className="h-3 w-3" aria-hidden="true" />
                {showRiderFit ? "Hide Rider Fit" : "Check Rider Fit"}
              </button>
            </div>
          </div>

          {/* Clean obsidian studio — real variant photo, no colour wash */}
          <div
            className={`relative mx-5 mb-5 flex items-center justify-center overflow-hidden rounded-xl border border-[#292929] bg-[#0b0b0c] ${
              wide
                ? "min-h-[min(42vh,380px)] p-4 sm:min-h-[min(48vh,460px)]"
                : compact
                  ? "min-h-[220px] p-4"
                  : "min-h-[260px] p-4 sm:min-h-[300px]"
            }`}
          >
            <span
              className="pointer-events-none absolute left-[8%] top-[8%] z-0 font-sans text-[clamp(32px,5vw,64px)] font-extrabold leading-none tracking-tight text-[#151515] whitespace-nowrap"
              aria-hidden="true"
            >
              {bike.name.toUpperCase()}
            </span>
            <div
              className="pointer-events-none absolute inset-x-12 bottom-3 z-0 h-10 rounded-full opacity-[0.15] blur-2xl transition-colors duration-500"
              style={{ backgroundColor: selectedVariant.hex || "#c2aa67" }}
              aria-hidden="true"
            />
            <div className="relative z-[1] mx-auto inline-block max-w-full transition-opacity duration-300">
              <img
                key={selectedVariant.id}
                data-testid="config-bike-img"
                src={selectedVariant.image_url || bike.hero_image_url}
                alt={`${bike.name} — ${selectedVariant.name}`}
                className={`block w-auto max-w-full object-contain drop-shadow-[0_20px_40px_rgba(0,0,0,0.85)] ${
                  wide ? "max-h-[min(40vh,420px)]" : "max-h-[240px]"
                }`}
                style={{ filter: "none" }}
              />
              {activeZones.map(({ zone, accessoryIds, isSelected, isHovered }) => {
                const coord = getZoneCoord(bike.id, zone);
                const fittedCount = accessoryIds.filter((id) =>
                  selectedAccessoryIds.includes(id)
                ).length;
                return (
                  <button
                    key={zone}
                    type="button"
                    data-testid={`hotspot-${zone}`}
                    data-hotspot-lit={isSelected ? "true" : "false"}
                    onClick={() => toggleZone(zone)}
                    style={{ left: `${coord.x}%`, top: `${coord.y}%` }}
                    className="group absolute z-20 -translate-x-1/2 -translate-y-1/2 cursor-pointer focus:outline-none"
                    title={`${coord.label} (${accessoryIds.length} item${accessoryIds.length > 1 ? "s" : ""})`}
                  >
                    <span
                      className={`mx-auto flex h-4 w-4 items-center justify-center rounded-full border transition-colors ${
                        isSelected
                          ? "border-[#d4af37] bg-[#0b0b0c]/90"
                          : isHovered
                            ? "border-white/70 bg-black/70"
                            : "border-white/60 bg-black/70"
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          isSelected ? "bg-[#d4af37]" : "bg-white/80"
                        }`}
                      />
                    </span>
                    <span
                      className={`mt-1 block whitespace-nowrap rounded border px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider transition-colors ${
                        isSelected
                          ? "border-[#d4af37]/60 bg-[#0b0b0c]/95 text-[#e6c767]"
                          : "border-white/25 bg-[#0b0b0c]/85 text-neutral-300"
                      }`}
                    >
                      {coord.label}
                      {fittedCount > 1 ? ` · ${fittedCount}` : ""}
                      {zone === "seating" && isSelected
                        ? ` ${bike.std_seat_height_mm}→${seatHeightMm}mm`
                        : ""}
                    </span>
                  </button>
                );
              })}
            </div>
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
        <div
          className={`flex flex-col justify-between border border-[#292929] bg-[#111111] ${
            wide ? "xl:col-span-4" : "lg:col-span-5"
          }`}
        >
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
          <div
            className={`flex-1 divide-y divide-[#1e1e1e] overflow-y-auto ${
              wide ? "max-h-[min(36vh,420px)]" : "max-h-[320px]"
            }`}
          >
            {compatibleAccessories.map((acc) => {
              const checked = selectedAccessoryIds.includes(acc.id);
              const isShortRider = acc.functional_tags.includes("ergonomics_short_rider");
              return (
                <button
                  key={acc.id}
                  type="button"
                  data-testid="accessory-row"
                  aria-pressed={checked}
                  onMouseEnter={() => setHoveredAccessoryId(acc.id)}
                  onMouseLeave={() => setHoveredAccessoryId(null)}
                  onClick={() => onToggleAccessory(acc.id)}
                  className={`flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors cursor-pointer ${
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

      <StudioInspectModal
        open={studioOpen}
        onClose={() => setStudioOpen(false)}
        modelName={bike.name}
        variantName={selectedVariant.name}
        imageUrl={selectedVariant.image_url || bike.hero_image_url}
        onRoadPriceLabel={`On-road ${breakdown.city}: ${formatInr(breakdown.totalOnRoadInr)}`}
        variants={studioVariants}
        onSelectVariant={onSelectVariant}
      >
        {[...fittedByZone.entries()].map(([zone, accs]) => {
          const coord = getZoneCoord(bike.id, zone);
          return (
            <div
              key={zone}
              className="absolute z-20 -translate-x-1/2 -translate-y-1/2"
              style={{ left: `${coord.x}%`, top: `${coord.y}%` }}
            >
              <span className="mx-auto flex h-4 w-4 items-center justify-center rounded-full border border-[#d4af37] bg-[#0b0b0c]/90">
                <span className="h-1.5 w-1.5 rounded-full bg-[#d4af37]" />
              </span>
              <div className="mt-2 min-w-[180px] max-w-[220px] space-y-1.5 rounded-lg border border-white/15 bg-black/80 px-2 py-2 shadow-xl backdrop-blur-sm">
                {accs.map((acc) => (
                  <div key={acc.id} className="flex items-center gap-2">
                    {acc.image_url ? (
                      <img
                        src={acc.image_url}
                        alt=""
                        className="h-9 w-10 shrink-0 border border-white/10 object-cover"
                      />
                    ) : null}
                    <div className="min-w-0">
                      <p className="truncate text-[10px] font-semibold text-white">{acc.name}</p>
                      <p className="font-mono text-[10px] text-amber-300">
                        +{formatInr(acc.price_inr)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </StudioInspectModal>
    </section>
  );
}
