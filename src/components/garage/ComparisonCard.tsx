"use client";

import { AlertTriangle, Check, ChevronRight, Compass, ShieldCheck } from "lucide-react";
import { formatInr } from "@/lib/catalogue/builders";
import { ComparisonCardProps, ThemeConfig } from "@/lib/schemas/garage";

interface Props {
  data: ComparisonCardProps;
  theme: ThemeConfig;
  selectedBikeId: string;
  compact?: boolean;
  onSelectBikeForConfig: (bikeId: string) => void;
  onSelectBikeForBooking: (bikeId: string) => void;
}

export function ComparisonCard({
  data,
  theme,
  selectedBikeId,
  compact = false,
  onSelectBikeForConfig,
  onSelectBikeForBooking,
}: Props) {
  const pad = compact ? "p-3.5" : "p-5";
  return (
    <section aria-labelledby="comparison-heading" className={`w-full ${compact ? "space-y-3" : "space-y-5"}`}>
      <div className={`relative overflow-hidden border-b border-[#292929] bg-[#111111] ${compact ? "px-3.5 pb-3 pt-2" : "px-5 pb-4 pt-3"}`}>
        <div
          className="pointer-events-none absolute inset-0 bg-cover bg-[center_top] opacity-[0.12]"
          style={{ backgroundImage: "url(/skins/re/atmosphere/story-grid.png)" }}
          aria-hidden="true"
        />
        <div className="relative z-[1] flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="re-eyebrow text-[#c2aa67]">
            {data.city} On-Road Comparison · Budget Cap {formatInr(data.budgetOnRoadInr)}
          </p>
          <h2
            id="comparison-heading"
            className={`mt-1 font-display font-semibold leading-[1.05] tracking-tight text-[#f3f3f0] ${
              compact ? "text-xl sm:text-2xl" : "text-3xl sm:text-4xl"
            }`}
          >
            {data.title}
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-[#deddd9]">{data.subtitle}</p>
        </div>
        <div className="flex items-center gap-2 border border-[#c2aa67] bg-[#35332d] px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-[#c2aa67]">
          <Compass className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{data.items.filter((i) => i.withinBudget).length} of {data.items.length} within budget</span>
        </div>
        </div>
      </div>

      <div className={`grid grid-cols-1 ${compact ? "gap-3 md:grid-cols-2" : "gap-4 md:grid-cols-2 xl:grid-cols-3"}`}>
        {data.items.map((item) => {
          const isSelected = item.bikeId === selectedBikeId;
          return (
            <article
              key={item.bikeId}
              className={`group relative flex flex-col justify-between border transition-all duration-200 ${
                item.recommended
                  ? "border-[#c2aa67] bg-[linear-gradient(160deg,_#1a1710_0%,_#111111_100%)] shadow-[0_0_0_1px_#35332d]"
                  : isSelected
                  ? "border-[#d52820] bg-[#151515]"
                  : "border-[#292929] bg-[#151515] hover:border-[#353535] hover:bg-[#171717]"
              }`}
            >
              {/* Top status strip */}
              <div className={`flex items-center justify-between px-4 py-2.5 border-b ${item.recommended ? "border-[#2d2a1a] bg-[#1c1912]" : "border-[#262626]"}`}>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#a3a3a3]">
                    {item.category}
                  </span>
                  {item.recommended && (
                    <span className="inline-flex items-center gap-1 bg-[#c2aa67] px-2 py-0.5 text-[10px] font-black uppercase tracking-widest text-[#111111]">
                      <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                      Top Fit
                    </span>
                  )}
                </div>

                {item.withinBudget ? (
                  <span className="inline-flex items-center gap-1 border border-emerald-500/40 bg-emerald-950/50 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
                    <Check className="h-3 w-3" aria-hidden="true" />
                    Within budget
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 border border-amber-500/40 bg-amber-950/50 px-2 py-0.5 text-[11px] font-semibold text-amber-300">
                    <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                    Over by {formatInr(Math.abs(item.budgetDeltaInr))}
                  </span>
                )}
              </div>

              {/* Studio spotlight image */}
              <div className="relative flex h-52 items-center justify-center overflow-hidden bg-[radial-gradient(ellipse_at_60%_50%,_rgba(212,175,55,0.14)_0%,_rgba(12,12,12,0.98)_68%)] px-4 py-3">
                <img
                  src={item.heroImageUrl}
                  alt={`${item.name} studio motorcycle view`}
                  className="max-h-44 w-auto object-contain transition-transform duration-300 group-hover:scale-[1.04]"
                />
                {item.recommended && (
                  <div className="absolute bottom-2.5 right-3 h-1.5 w-1.5 bg-[#c2aa67]" aria-hidden="true" />
                )}
              </div>

              {/* Specs & pricing */}
              <div className={`flex flex-1 flex-col justify-between space-y-3 ${pad}`}>
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className={`font-display font-semibold leading-tight tracking-tight text-[#f3f3f0] ${compact ? "text-lg" : "text-2xl"}`}>
                      {item.name}
                    </h3>
                    <div className="shrink-0 text-right">
                      <p className="font-mono text-base font-bold text-[#f5f5f5]">
                        {formatInr(item.startingOnRoadInr)}
                      </p>
                      <p className="text-[11px] text-[#a3a3a3]">
                        On-road {data.city}
                      </p>
                    </div>
                  </div>

                  {/* Key spec strip */}
                  <dl className="mt-3 grid grid-cols-4 gap-1.5 border-y border-[#242424] py-2.5 text-center">
                    <div className="bg-[#0e0e0e] px-1 py-1.5">
                      <dt className="text-[10px] font-bold uppercase tracking-widest text-[#737373]">Engine</dt>
                      <dd className="mt-0.5 font-mono text-xs font-bold text-[#f5f5f5]">
                        {item.engineCc}cc
                      </dd>
                    </div>
                    <div className="bg-[#0e0e0e] px-1 py-1.5">
                      <dt className="text-[10px] font-bold uppercase tracking-widest text-[#737373]">Power</dt>
                      <dd className="mt-0.5 font-mono text-xs font-bold text-[#f5f5f5]">
                        {item.powerPs} PS
                      </dd>
                    </div>
                    <div className="bg-[#0e0e0e] px-1 py-1.5">
                      <dt className="text-[10px] font-bold uppercase tracking-widest text-[#737373]">Seat</dt>
                      <dd className="mt-0.5 font-mono text-xs font-bold text-[#c2aa67]">
                        {item.minSeatHeightMm}mm
                      </dd>
                    </div>
                    <div className="bg-[#0e0e0e] px-1 py-1.5">
                      <dt className="text-[10px] font-bold uppercase tracking-widest text-[#737373]">Clrnc</dt>
                      <dd className="mt-0.5 font-mono text-xs font-bold text-[#f5f5f5]">
                        {item.groundClearanceMm}mm
                      </dd>
                    </div>
                  </dl>

                  {/* Rider fit notes */}
                  <ul className="mt-3 space-y-1.5 text-xs leading-relaxed text-[#c9c9c9]">
                    {item.fitNotes.map((note, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="mt-1.5 h-1 w-1 shrink-0 bg-[#d52820]" aria-hidden="true" />
                        <span>{note}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => onSelectBikeForConfig(item.bikeId)}
                    className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-[11px] font-black uppercase tracking-widest transition-colors cursor-pointer ${
                      item.recommended
                        ? "bg-[#d52820] text-white hover:bg-[#b9221b]"
                        : "border border-[#353535] bg-[#1a1a1a] text-[#f3f3f0] hover:border-[#c2aa67] hover:bg-[#35332d] hover:text-[#c2aa67]"
                    }`}
                  >
                    <span>{theme.copy.configureCta}</span>
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectBikeForBooking(item.bikeId)}
                    className="border border-[#3f3f46] px-3 py-2.5 text-[11px] font-bold uppercase tracking-widest text-[#d4d4d8] hover:border-[#f5f5f5] hover:text-white transition-colors cursor-pointer"
                  >
                    Test Ride
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
