"use client";

import { Compass } from "lucide-react";
import { formatInr } from "@/lib/catalogue/builders";
import { RiderContext } from "@/lib/schemas/garage";

const ROUTES = [
  "Spiti Valley",
  "Ladakh",
  "Konkan Coast",
  "Mumbai & Western Ghats",
  "Mumbai & Beyond",
];

const BUDGETS = [300000, 425000, 450000, 550000];
const HEIGHTS = ["5'3\"", "5'8\"", "5'10\"", "Standard"];
const PILLION = ["solo", "occasional", "frequent"];

interface Props {
  rider: RiderContext;
  onChange: (next: RiderContext) => void;
}

export function RiderContextPills({ rider, onChange }: Props) {
  return (
    <div className="flex flex-nowrap items-center gap-2 overflow-x-auto text-xs text-[#b3b3b3] whitespace-nowrap">
      <span className="inline-flex items-center gap-1 font-semibold uppercase tracking-wider text-[#c2aa67]">
        <Compass className="h-3.5 w-3.5" aria-hidden="true" />
        {rider.riderName === "Rider" ? "Mumbai Showroom" : rider.riderName}
      </span>

      <label className="inline-flex items-center gap-1 border border-[#2a2a2a] bg-[#161616] px-2 py-0.5">
        <span className="visually-hidden">Route and terrain</span>
        <select
          value={ROUTES.includes(rider.destination) ? rider.destination : rider.destination}
          onChange={(e) => onChange({ ...rider, destination: e.target.value })}
          className="max-w-[11rem] cursor-pointer bg-transparent text-[#f5f5f5] outline-none"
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

      <label className="inline-flex items-center gap-1 border border-[#2a2a2a] bg-[#161616] px-2 py-0.5 font-mono">
        <span className="visually-hidden">On-road budget cap</span>
        <select
          value={
            BUDGETS.includes(rider.budgetOnRoadInr)
              ? String(rider.budgetOnRoadInr)
              : String(rider.budgetOnRoadInr)
          }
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

      <label className="inline-flex items-center gap-1 border border-[#2a2a2a] bg-[#161616] px-2 py-0.5">
        <span className="visually-hidden">Rider height</span>
        <select
          value={HEIGHTS.includes(rider.riderHeight) ? rider.riderHeight : rider.riderHeight}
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

      <label className="inline-flex items-center gap-1 border border-[#2a2a2a] bg-[#161616] px-2 py-0.5">
        <span className="visually-hidden">Pillion preference</span>
        <select
          value={PILLION.includes(rider.pillion) ? rider.pillion : rider.pillion}
          onChange={(e) => onChange({ ...rider, pillion: e.target.value })}
          className="cursor-pointer bg-transparent text-[#f5f5f5] outline-none"
        >
          {!PILLION.includes(rider.pillion) && (
            <option value={rider.pillion}>{rider.pillion}</option>
          )}
          {PILLION.map((p) => (
            <option key={p} value={p}>
              {p} pillion
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
