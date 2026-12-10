"use client";

import { CSSProperties } from "react";
import { Calculator, ChevronRight } from "lucide-react";
import { formatInr } from "@/lib/catalogue/builders";
import { CalculatorCardProps, ThemeConfig } from "@/lib/schemas/garage";

interface Props {
  data: CalculatorCardProps;
  theme: ThemeConfig;
  compact?: boolean;
  onChangeDownPayment: (pct: number) => void;
  onChangeTenure: (months: number) => void;
  onOpenBooking: () => void;
  onBackToConfig: () => void;
}

export function CalculatorCard({
  data,
  theme,
  compact = false,
  onChangeDownPayment,
  onChangeTenure,
  onOpenBooking,
  onBackToConfig,
}: Props) {
  const dpPercentValue = Math.round(data.downPaymentPct * 100);
  const minDp = Math.round(data.minDownPaymentPct * 100);
  const maxDp = Math.round(data.maxDownPaymentPct * 100);
  const progressPct = ((dpPercentValue - minDp) / (maxDp - minDp)) * 100;

  return (
    <section
      aria-labelledby={compact ? undefined : "calc-heading"}
      className={`w-full border border-[#292929] bg-[#111111] ${compact ? "max-h-[420px] overflow-y-auto" : ""}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#272727] bg-[#151515] px-6 py-4">
        <div>
          <p className="re-eyebrow text-[#c2aa67]">
            {data.breakdown.city} On-Road Finance Estimator · {data.aprPct}% APR Indicative
          </p>
          <h2
            id={compact ? "calc-heading-dock" : "calc-heading"}
            className={`font-serif font-normal tracking-tight text-[#f3f3f0] ${compact ? "text-xl" : "text-3xl"}`}
          >
            {data.bikeName} ({data.variantName})
          </h2>
        </div>
        <button
          type="button"
          onClick={onBackToConfig}
          className="border border-[#c2aa67] bg-[#35332d] px-3 py-1.5 text-[11px] font-bold uppercase tracking-widest text-[#c2aa67] hover:bg-[#c2aa67] hover:text-[#111111] transition-colors cursor-pointer"
        >
          Adjust Build
        </button>
      </div>

      <div className="grid grid-cols-1 gap-6 p-6 lg:grid-cols-12">
        {/* Controls */}
        <div className="lg:col-span-7 space-y-6">
          {/* Down Payment Range Slider */}
          <div className="space-y-2 border border-[#242424] bg-[#0d0d0d] p-5">
            <div className="flex items-baseline justify-between gap-2">
              <label
                htmlFor="emi-down-payment-slider"
                className="text-xs font-bold uppercase tracking-[0.2em] text-[#c9c9c9]"
              >
                Down Payment ({dpPercentValue}%)
              </label>
              <span className="font-mono text-xl font-bold text-[#c2aa67]">
                {formatInr(data.downPaymentInr)}
              </span>
            </div>

            <input
              id="emi-down-payment-slider"
              type="range"
              min={minDp}
              max={maxDp}
              step={5}
              value={dpPercentValue}
              aria-valuetext={`${dpPercentValue} percent, ${formatInr(data.downPaymentInr)}`}
              onChange={(e) => onChangeDownPayment(Number(e.target.value) / 100)}
              style={{ "--slider-progress": `${progressPct}%` } as CSSProperties}
              className="re-slider"
            />

            <div className="flex justify-between font-mono text-[11px] text-[#737373]">
              <span>{minDp}% Min</span>
              <span>Loan Principal: {formatInr(data.loanPrincipalInr)}</span>
              <span>{maxDp}% Max</span>
            </div>
          </div>

          {/* Tenure selector */}
          <div className="space-y-3 border border-[#242424] bg-[#0d0d0d] p-5">
            <span className="block text-xs font-bold uppercase tracking-[0.2em] text-[#c9c9c9]">
              Loan Tenure (Months)
            </span>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {data.allowedTenuresMonths.map((months) => {
                const active = months === data.tenureMonths;
                return (
                  <button
                    key={months}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onChangeTenure(months)}
                    className={`border py-2.5 font-mono text-sm font-bold transition-all cursor-pointer ${
                      active
                        ? "border-[#c2aa67] bg-[#c2aa67] text-[#0c0c0c]"
                        : "border-[#2a2a2a] bg-[#161616] text-[#c9c9c9] hover:border-[#c2aa67] hover:bg-[#1f1c12] hover:text-[#c2aa67]"
                    }`}
                  >
                    {months}m
                  </button>
                );
              })}
            </div>
          </div>

          {/* Configured Bike Preview Strip */}
          <div className="flex items-center gap-4 border border-[#242424] bg-[#0d0d0d] p-4">
            <img
              src={data.imageUrl}
              alt={`${data.bikeName} ${data.variantName}`}
              className="h-20 w-28 object-contain"
            />
            <div className="flex-1 text-xs space-y-1">
              <p className="font-bold uppercase tracking-wider text-[#c9c9c9]">
                Configured {data.breakdown.city} On-Road Total
              </p>
              <p className="font-mono text-lg font-bold text-[#f5f5f5]">
                {formatInr(data.breakdown.totalOnRoadInr)}
              </p>
              <p className="text-[#737373]">
                Includes {formatInr(data.breakdown.accessoriesInr)} accessories + RTO & insurance
              </p>
            </div>
          </div>
        </div>

        {/* Live EMI Summary Panel */}
        <div className="lg:col-span-5 flex flex-col justify-between border border-[#c2aa67]/60 bg-[linear-gradient(160deg,_#1b1811_0%,_#0f0f0f_100%)] p-6 space-y-6">
          <div>
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.2em] text-[#c2aa67]">
              <Calculator className="h-4 w-4" aria-hidden="true" />
              <span>Estimated Monthly EMI</span>
            </div>
            <p className="mt-3 font-mono text-5xl font-bold tracking-tight text-[#f5f5f5]">
              {formatInr(data.monthlyEmiInr)}
              <span className="ml-1.5 text-base font-normal text-[#a3a3a3]">/ mo</span>
            </p>
            <p className="mt-1 text-xs text-[#b3b3b3]">
              For {data.tenureMonths} months at {data.aprPct}% reducing-balance APR
            </p>
          </div>

          <dl className="space-y-2.5 border-y border-[#2d2a22] py-4 text-xs">
            <div className="flex justify-between">
              <dt className="text-[#b3b3b3]">On-Road Price ({data.breakdown.city})</dt>
              <dd className="font-mono font-semibold text-[#f5f5f5]">
                {formatInr(data.breakdown.totalOnRoadInr)}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#b3b3b3]">Upfront Down Payment ({dpPercentValue}%)</dt>
              <dd className="font-mono font-semibold text-[#c2aa67]">
                {formatInr(data.downPaymentInr)}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#b3b3b3]">Financed Principal</dt>
              <dd className="font-mono font-semibold text-[#f5f5f5]">
                {formatInr(data.loanPrincipalInr)}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#b3b3b3]">Estimated Total Interest</dt>
              <dd className="font-mono font-semibold text-[#f5f5f5]">
                {formatInr(data.totalInterestInr)}
              </dd>
            </div>
            <div className="flex justify-between border-t border-[#2d2a22] pt-2">
              <dt className="font-semibold text-[#f5f5f5]">Total Loan Payable</dt>
              <dd className="font-mono font-bold text-[#f5f5f5]">
                {formatInr(data.totalPayableInr)}
              </dd>
            </div>
          </dl>

          <button
            type="button"
            onClick={onOpenBooking}
            className="inline-flex w-full items-center justify-center gap-2 bg-[#d52820] px-4 py-3 text-[11px] font-black uppercase tracking-widest text-white hover:bg-[#b9221b] transition-colors cursor-pointer"
          >
            <span>{theme.copy.bookCta}</span>
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  );
}
