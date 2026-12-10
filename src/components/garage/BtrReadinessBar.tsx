"use client";

import { CalendarClock, IndianRupee, Landmark } from "lucide-react";
import { formatInr, type BtrReadinessSnapshot } from "@/lib/catalogue/builders";

interface Props {
  snapshot: BtrReadinessSnapshot;
  onLockWeekend: () => void;
}

export function BtrReadinessBar({ snapshot, onLockWeekend }: Props) {
  return (
    <aside
      aria-label="Showroom weekend readiness"
      className="flex flex-wrap items-center justify-between gap-3 border border-[#35332d] bg-[#12100c]/95 px-4 py-3 shadow-[0_12px_40px_rgba(0,0,0,0.35)]"
    >
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-5 gap-y-2 text-xs">
        <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#c2aa67]">
          Weekend Ready
        </span>
        <span className="inline-flex items-center gap-1.5 text-[#e5e5e5]">
          <Landmark className="h-3.5 w-3.5 text-[#c2aa67]" aria-hidden="true" />
          <span className="font-medium">{snapshot.bikeName}</span>
          <span className="font-mono text-[#f5f5f5]">{formatInr(snapshot.totalOnRoadInr)}</span>
          <span className="text-[#737373]">on-road</span>
        </span>
        <span className="inline-flex items-center gap-1.5 text-[#e5e5e5]">
          <IndianRupee className="h-3.5 w-3.5 text-[#c2aa67]" aria-hidden="true" />
          <span className="font-mono text-[#f5f5f5]">{formatInr(snapshot.monthlyEmiInr)}/mo</span>
          <span className="text-[#737373]">
            {snapshot.tenureMonths}m · {snapshot.aprPct}% APR
          </span>
        </span>
        <span className="inline-flex items-center gap-1.5 text-[#e5e5e5]">
          <CalendarClock className="h-3.5 w-3.5 text-[#c2aa67]" aria-hidden="true" />
          <span>{snapshot.bayLabel}</span>
        </span>
      </div>
      <button
        type="button"
        onClick={onLockWeekend}
        className="shrink-0 bg-[#d52820] px-4 py-2 text-[11px] font-black uppercase tracking-widest text-white hover:bg-[#b9221b] transition-colors cursor-pointer"
      >
        Lock Weekend Test Ride
      </button>
    </aside>
  );
}
