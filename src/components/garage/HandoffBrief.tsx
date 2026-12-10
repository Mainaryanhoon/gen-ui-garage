"use client";

import { CheckCircle2, ClipboardCheck, MapPin, ShieldCheck } from "lucide-react";
import { formatInr } from "@/lib/catalogue/builders";
import { HandoffBriefProps } from "@/lib/schemas/garage";

interface Props {
  data: HandoffBriefProps;
  onEditBuild: () => void;
  onChangeSlot: () => void;
}

const BAY_STEPS = [
  "Unit Reserved",
  "Ergonomic/GMA Fitment Queued",
  "Mumbai On-Road & EMI Sheet Staged",
];

function VipPassMark({ code }: { code: string }) {
  const cells = Array.from({ length: 81 }, (_, i) => {
    const ch = code.charCodeAt(i % code.length);
    return ((ch + i * 7) % 5) > 1;
  });
  return (
    <svg viewBox="0 0 90 90" className="h-24 w-24" aria-hidden="true">
      <rect width="90" height="90" fill="#0c0c0c" stroke="#c2aa67" />
      <rect x="6" y="6" width="18" height="18" fill="none" stroke="#c2aa67" strokeWidth="3" />
      <rect x="66" y="6" width="18" height="18" fill="none" stroke="#c2aa67" strokeWidth="3" />
      <rect x="6" y="66" width="18" height="18" fill="none" stroke="#c2aa67" strokeWidth="3" />
      {cells.map((on, i) => {
        const x = (i % 9) * 8 + 10;
        const y = Math.floor(i / 9) * 8 + 10;
        return on ? <rect key={i} x={x} y={y} width="6" height="6" fill="#c2aa67" /> : null;
      })}
    </svg>
  );
}

export function HandoffBrief({ data, onEditBuild, onChangeSlot }: Props) {
  return (
    <section aria-labelledby="handoff-heading" className="w-full border border-[#c2aa67]/60 bg-[#111111]">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#2a2a2a] bg-[#161310] px-6 py-4">
        <div className="flex items-center gap-3">
          <CheckCircle2 className="h-6 w-6 text-[#c2aa67]" aria-hidden="true" />
          <div>
            <p className="re-eyebrow text-[#c2aa67]">
              VIP Showroom Pass · {data.city}
            </p>
            <h2
              id="handoff-heading"
              className="font-serif text-3xl font-normal tracking-tight text-[#f3f3f0]"
            >
              Reserved for {data.rider.riderName} — {data.bookingReference}
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onEditBuild}
            className="border border-[#c2aa67] bg-[#35332d] px-3 py-2 text-[11px] font-bold uppercase tracking-widest text-[#c2aa67] hover:bg-[#c2aa67] hover:text-[#111111] transition-colors cursor-pointer"
          >
            Adjust Build
          </button>
          <button
            type="button"
            onClick={onChangeSlot}
            className="border border-[#3f3f46] px-3 py-2 text-[11px] font-bold uppercase tracking-widest text-[#d4d4d8] hover:border-[#f5f5f5] hover:text-white transition-colors cursor-pointer"
          >
            Reschedule Bay
          </button>
        </div>
      </div>

      <ol className="grid grid-cols-1 gap-px border-b border-[#2a2a2a] bg-[#2a2a2a] sm:grid-cols-3">
        {BAY_STEPS.map((step, idx) => (
          <li
            key={step}
            className="flex items-center gap-2 bg-[#141210] px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-[#c2aa67]"
          >
            <span className="flex h-5 w-5 items-center justify-center bg-[#c2aa67] font-mono text-[10px] text-[#0c0c0c]">
              {idx + 1}
            </span>
            {step}
          </li>
        ))}
      </ol>

      <div className="grid grid-cols-1 gap-6 p-6 lg:grid-cols-12">
        <div className="lg:col-span-5 flex flex-col justify-between border border-[#242424] bg-[#0d0d0d] p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <VipPassMark code={data.bookingReference} />
            <div className="flex-1 text-right">
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#c2aa67]">
                Bay Ticket
              </p>
              <p className="font-mono text-sm text-[#f5f5f5]">{data.bookingReference}</p>
              <p className="text-xs text-[#a3a3a3]">
                {data.day} · {data.slot}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-center bg-[radial-gradient(ellipse_at_center,_rgba(212,175,55,0.14)_0%,_rgba(13,13,13,0.97)_75%)] py-4">
            <img
              src={data.imageUrl}
              alt={`${data.bikeName} in ${data.variantName}`}
              className="max-h-44 w-auto object-contain"
            />
          </div>

          <div className="space-y-2 border-t border-[#242424] pt-4">
            <div className="flex items-center justify-between">
              <span className="font-serif text-2xl font-normal tracking-tight text-[#f3f3f0]">
                {data.bikeName}
              </span>
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#c9c9c9]">
                <span
                  className="h-3 w-3 border border-white/30"
                  style={{ backgroundColor: data.variantHex }}
                  aria-hidden="true"
                />
                {data.variantName}
              </span>
            </div>

            <div className="flex items-center gap-2 text-xs text-[#c2aa67]">
              <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                {data.dealer.name} · {data.day} at {data.slot}
              </span>
            </div>
          </div>

          <dl className="space-y-1.5 border-t border-[#242424] pt-3 text-xs">
            <div className="flex justify-between">
              <dt className="text-[#a3a3a3]">Total On-Road ({data.city})</dt>
              <dd className="font-mono font-bold text-[#f5f5f5]">
                {formatInr(data.breakdown.totalOnRoadInr)}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#a3a3a3]">
                EMI ({data.financeSummary.tenureMonths}m @ {data.financeSummary.aprPct}% APR)
              </dt>
              <dd className="font-mono font-semibold text-[#c2aa67]">
                {formatInr(data.financeSummary.monthlyEmiInr)}/mo
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#a3a3a3]">Upfront Down Payment</dt>
              <dd className="font-mono text-[#c9c9c9]">
                {formatInr(data.financeSummary.downPaymentInr)}
              </dd>
            </div>
          </dl>
        </div>

        <div className="lg:col-span-7 flex flex-col justify-between space-y-5">
          <div className="border border-[#242424] bg-[#0d0d0d] p-5 space-y-3">
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.2em] text-[#c2aa67]">
              <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
              <span>Showroom Preparation Checklist</span>
            </div>
            <ul className="space-y-2.5 text-sm text-[#e0e0e0] leading-relaxed">
              {data.dealerPrepChecklist.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2.5">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#c2aa67]" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="border border-[#242424] bg-[#0d0d0d] p-5 space-y-3">
            <h3 className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#a3a3a3]">
              Configured Genuine Accessories ({data.accessories.length})
            </h3>
            {data.accessories.length === 0 ? (
              <p className="text-xs text-[#737373]">Standard factory specification (no extra accessories selected).</p>
            ) : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {data.accessories.map((acc) => (
                  <div
                    key={acc.id}
                    className="flex items-center justify-between border border-[#1e1e1e] bg-[#111111] px-3 py-2 text-xs"
                  >
                    <div className="min-w-0 pr-2">
                      <p className="truncate font-semibold text-[#f0f0f0]">{acc.name}</p>
                      <p className="font-mono text-[10px] text-[#737373]">{acc.sku}</p>
                    </div>
                    <span className="shrink-0 font-mono font-bold text-[#c2aa67]">
                      {formatInr(acc.price_inr)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
