"use client";

function parseHeightToMm(height: string): number | null {
  const match = height.match(/(\d)'\s*(\d{1,2})/);
  if (!match) return null;
  const feet = Number.parseInt(match[1], 10);
  const inches = Number.parseInt(match[2], 10);
  if (!Number.isFinite(feet) || !Number.isFinite(inches)) return null;
  return Math.round((feet * 12 + inches) * 25.4);
}

interface Props {
  riderHeight: string;
  seatHeightMm: number;
  lowSeatActive: boolean;
}

export function RiderFitOverlay({ riderHeight, seatHeightMm, lowSeatActive }: Props) {
  const riderMm = parseHeightToMm(riderHeight) ?? 1753;
  const inseamMm = Math.round(riderMm * 0.46);
  const reachDelta = inseamMm - seatHeightMm;
  const flatFoot = reachDelta >= 12;
  const tipToe = !flatFoot && reachDelta >= -28;
  const reachLabel = flatFoot ? "Flat-foot reach" : tipToe ? "Tip-toe reach" : "Lift needed";

  const groundY = 168;
  const seatY = groundY - seatHeightMm / 12;
  const riderHeadY = groundY - riderMm / 12;
  const heelLift = flatFoot ? 0 : tipToe ? 8 : 16;

  return (
    <div
      className="pointer-events-none absolute inset-0 z-10 flex items-end justify-end p-3"
      aria-hidden="true"
    >
      <div className="w-[210px] border border-[#c2aa67]/70 bg-[#0c0c0c]/88 p-2 backdrop-blur-sm">
        <p className="mb-1 text-[9px] font-bold uppercase tracking-[0.16em] text-[#c2aa67]">
          Rider Fit · {riderHeight}
          {lowSeatActive ? " · Low Seat" : ""}
        </p>
        <svg viewBox="0 0 200 190" className="h-[148px] w-full" role="img">
          <title>
            {reachLabel}: seat {seatHeightMm}mm vs {riderHeight}
          </title>
          <line x1="12" y1={groundY} x2="188" y2={groundY} stroke="#3a3528" strokeWidth="2" />
          <text x="14" y={groundY + 14} fill="#737373" fontSize="8">
            Ground
          </text>
          <rect x="78" y={seatY} width="54" height="6" fill="#c2aa67" opacity="0.9" />
          <line x1="105" y1={seatY} x2="105" y2={groundY} stroke="#c2aa67" strokeDasharray="3 3" />
          <text x="136" y={seatY + 4} fill="#c2aa67" fontSize="8">
            {seatHeightMm}mm
          </text>
          <circle cx="92" cy={riderHeadY + 10} r="7" fill="#f5f5f5" />
          <line
            x1="92"
            y1={riderHeadY + 17}
            x2="92"
            y2={seatY - 2}
            stroke="#e5e5e5"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <line
            x1="92"
            y1={seatY}
            x2="78"
            y2={groundY - heelLift}
            stroke="#c8c0a0"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <line
            x1="92"
            y1={seatY}
            x2="118"
            y2={groundY - heelLift}
            stroke="#c8c0a0"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <line x1="92" y1={riderHeadY + 28} x2="118" y2={seatY + 8} stroke="#e5e5e5" strokeWidth="2" />
        </svg>
        <p className="text-[10px] font-semibold text-[#f5f5f5]">{reachLabel}</p>
        <p className="text-[10px] text-[#a3a3a3]">
          Seat {seatHeightMm}mm{lowSeatActive ? " (805mm Low Seat Fit)" : ""} vs {riderHeight}
        </p>
      </div>
    </div>
  );
}
