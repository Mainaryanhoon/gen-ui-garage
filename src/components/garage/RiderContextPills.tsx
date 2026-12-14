"use client";

import { useState } from "react";
import { ChevronDown, Compass, SlidersHorizontal } from "lucide-react";
import { formatInr } from "@/lib/catalogue/builders";
import { formatPillionLabel } from "@/lib/formatTitleCase";
import { SUPPORTED_CITIES } from "@/lib/catalogue/cityPricing";
import { Catalogue, RiderContext } from "@/lib/schemas/garage";

const ROUTES = [
  "Open riding",
  "Spiti Valley",
  "Ladakh",
  "Konkan Coast",
  "Mumbai & Western Ghats",
];

const BUDGETS = [300000, 425000, 450000, 550000];
const HEIGHTS = ["5'3\"", "5'8\"", "5'10\"", "Standard"];
const PILLION = ["solo", "occasional", "frequent"];

interface Props {
  rider: RiderContext;
  catalogue?: Catalogue;
  selectedBikeId?: string;
  compactSplit?: boolean;
  onChange: (next: RiderContext) => void;
  onSelectBike?: (bikeId: string) => void;
}

export function RiderContextPills({
  rider,
  catalogue,
  selectedBikeId,
  compactSplit = false,
  onChange,
  onSelectBike,
}: Props) {
  const [filtersOpen, setFiltersOpen] = useState(false);

  const activeFilterCount = [
    rider.destination !== "Open riding",
    rider.budgetOnRoadInr !== 450000,
    rider.riderHeight !== "Standard",
    rider.pillion !== "solo",
  ].filter(Boolean).length;

  const citySelect = (
    <label className="inline-flex shrink-0 items-center gap-1 border border-[#2a2a2a] bg-[#161616] px-2 py-0.5">
      <span className="visually-hidden">Pricing city</span>
      <select
        data-testid="city-select"
        value={rider.city}
        onChange={(e) => onChange({ ...rider, city: e.target.value })}
        className="max-w-[7.5rem] cursor-pointer bg-transparent text-[#f5f5f5] outline-none"
      >
        {!SUPPORTED_CITIES.includes(rider.city as (typeof SUPPORTED_CITIES)[number]) && (
          <option value={rider.city}>{rider.city}</option>
        )}
        {SUPPORTED_CITIES.map((city) => (
          <option key={city} value={city}>
            {city}
          </option>
        ))}
      </select>
    </label>
  );

  const modelSelect = catalogue && onSelectBike && (
    <label className="inline-flex shrink-0 items-center gap-1 border border-[#2a2a2a] bg-[#161616] px-2 py-0.5">
      <span className="visually-hidden">Active motorcycle</span>
      <select
        data-testid="model-select"
        value={selectedBikeId ?? catalogue.bikes[0]?.id}
        onChange={(e) => onSelectBike(e.target.value)}
        className="max-w-[9.5rem] cursor-pointer bg-transparent text-[#f5f5f5] outline-none"
      >
        {catalogue.bikes.map((bike) => (
          <option key={bike.id} value={bike.id}>
            {bike.name}
          </option>
        ))}
      </select>
    </label>
  );

  const profileSelects = (
    <>
      <label className="inline-flex shrink-0 items-center gap-1 border border-[#2a2a2a] bg-[#161616] px-2 py-0.5">
        <span className="visually-hidden">Route and terrain</span>
        <select
          value={ROUTES.includes(rider.destination) ? rider.destination : rider.destination}
          onChange={(e) => onChange({ ...rider, destination: e.target.value })}
          className="max-w-[10.5rem] cursor-pointer bg-transparent text-[#f5f5f5] outline-none"
        >
          {!ROUTES.includes(rider.destination) && (
            <option value={rider.destination}>{rider.destination}</option>
          )}
          {ROUTES.map((route) => (
            <option key={route} value={route}>
              {route}
            </option>
          ))}
        </select>
      </label>

      <label className="inline-flex shrink-0 items-center gap-1 border border-[#2a2a2a] bg-[#161616] px-2 py-0.5 font-mono">
        <span className="visually-hidden">On-road budget cap</span>
        <select
          value={String(rider.budgetOnRoadInr)}
          onChange={(e) =>
            onChange({ ...rider, budgetOnRoadInr: Number.parseInt(e.target.value, 10) })
          }
          className="cursor-pointer bg-transparent text-[#f5f5f5] outline-none"
        >
          {!BUDGETS.includes(rider.budgetOnRoadInr) && (
            <option value={rider.budgetOnRoadInr}>{formatInr(rider.budgetOnRoadInr)}</option>
          )}
          {BUDGETS.map((cap) => (
            <option key={cap} value={cap}>
              ≤ {formatInr(cap)}
            </option>
          ))}
        </select>
      </label>

      <label className="inline-flex shrink-0 items-center gap-1 border border-[#2a2a2a] bg-[#161616] px-2 py-0.5">
        <span className="visually-hidden">Rider height</span>
        <select
          value={rider.riderHeight}
          onChange={(e) => onChange({ ...rider, riderHeight: e.target.value })}
          className="cursor-pointer bg-transparent text-[#f5f5f5] outline-none"
        >
          {!HEIGHTS.includes(rider.riderHeight) && (
            <option value={rider.riderHeight}>{rider.riderHeight}</option>
          )}
          {HEIGHTS.map((h) => (
            <option key={h} value={h}>
              {h}
            </option>
          ))}
        </select>
      </label>

      <label className="inline-flex shrink-0 items-center gap-1 border border-[#2a2a2a] bg-[#161616] px-2 py-0.5">
        <span className="visually-hidden">Pillion preference</span>
        <select
          value={rider.pillion}
          onChange={(e) => onChange({ ...rider, pillion: e.target.value })}
          className="cursor-pointer bg-transparent text-[#f5f5f5] outline-none"
        >
          {!PILLION.includes(rider.pillion) && (
            <option value={rider.pillion}>{formatPillionLabel(rider.pillion)}</option>
          )}
          {PILLION.map((p) => (
            <option key={p} value={p}>
              {formatPillionLabel(p)}
            </option>
          ))}
        </select>
      </label>
    </>
  );

  if (compactSplit) {
    return (
      <div className="relative flex min-w-0 flex-col gap-1.5 text-xs text-[#b3b3b3]">
        <div className="flex h-9 min-w-0 flex-nowrap items-center gap-2 overflow-x-auto whitespace-nowrap">
          <span className="inline-flex shrink-0 items-center gap-1 font-semibold uppercase tracking-wider text-[#c2aa67]">
            <Compass className="h-3.5 w-3.5" aria-hidden="true" />
            {rider.riderName === "Rider" ? rider.city : rider.riderName}
          </span>
          {citySelect}
          {modelSelect}
          <button
            type="button"
            onClick={() => setFiltersOpen((o) => !o)}
            aria-expanded={filtersOpen}
            className={`inline-flex shrink-0 cursor-pointer items-center gap-1 border px-2 py-0.5 text-[11px] font-medium transition ${
              filtersOpen || activeFilterCount > 0
                ? "border-[#c2aa67]/60 bg-[#1a1812] text-[#e6c767]"
                : "border-[#2a2a2a] bg-[#161616] text-[#d4d4d4] hover:border-[#444]"
            }`}
          >
            <SlidersHorizontal className="h-3 w-3" aria-hidden="true" />
            <span>Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}</span>
            <ChevronDown
              className={`h-3 w-3 transition-transform ${filtersOpen ? "rotate-180" : ""}`}
              aria-hidden="true"
            />
          </button>
        </div>

        {filtersOpen && (
          <div className="flex flex-wrap items-center gap-2 border border-[#2a2a2a] bg-[#121212] p-2">
            {profileSelects}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-nowrap items-center gap-2 overflow-x-auto whitespace-nowrap text-xs text-[#b3b3b3]">
      <span className="inline-flex shrink-0 items-center gap-1 font-semibold uppercase tracking-wider text-[#c2aa67]">
        <Compass className="h-3.5 w-3.5" aria-hidden="true" />
        {rider.riderName === "Rider" ? `${rider.city} Showroom` : rider.riderName}
      </span>
      {citySelect}
      {profileSelects}
      {modelSelect}
    </div>
  );
}
