export type HotspotZone =
  | "cockpit"
  | "seating"
  | "luggage"
  | "protection"
  | "footControls"
  | "exhaust";

export interface HotspotCoord {
  x: number;
  y: number;
  label: string;
}

export const ZONE_COORDS: Record<HotspotZone, HotspotCoord> = {
  cockpit: { x: 60, y: 26, label: "Cockpit" },
  seating: { x: 45, y: 42, label: "Seating" },
  luggage: { x: 27, y: 47, label: "Luggage" },
  protection: { x: 56, y: 63, label: "Protection" },
  footControls: { x: 47, y: 67, label: "Foot Controls" },
  exhaust: { x: 35, y: 69, label: "Exhaust" },
};

const MODEL_NUDGE: Record<string, Partial<Record<HotspotZone, { x: number; y: number }>>> = {
  "classic-350": { luggage: { x: 24, y: 48 }, cockpit: { x: 62, y: 24 } },
  "himalayan-450": { luggage: { x: 26, y: 46 }, protection: { x: 55, y: 62 } },
  "scram-440": { cockpit: { x: 61, y: 25 } },
  "guerrilla-450": { seating: { x: 46, y: 40 } },
  "bear-650": { luggage: { x: 25, y: 45 }, exhaust: { x: 34, y: 70 } },
};

export function zoneCoordForBike(zone: HotspotZone, bikeId?: string): HotspotCoord {
  const base = ZONE_COORDS[zone];
  const nudge = bikeId ? MODEL_NUDGE[bikeId]?.[zone] : undefined;
  return { ...base, x: nudge?.x ?? base.x, y: nudge?.y ?? base.y };
}

export function inferHotspotZone(name: string, category?: string): HotspotZone {
  const text = `${name} ${category ?? ""}`.toLowerCase();
  if (/mirror|grip|windshield|screen|handlebar|bar end|cockpit|tripper|visor|cowl/.test(text)) {
    return "cockpit";
  }
  if (/seat|saddle|backrest|cushion/.test(text)) {
    return "seating";
  }
  if (/pannier|rack|bag|box|luggage|carrier|tail/.test(text)) {
    return "luggage";
  }
  if (/peg|foot|pedal|rubber|stand/.test(text)) {
    return "footControls";
  }
  if (/exhaust|silencer|muffler/.test(text)) {
    return "exhaust";
  }
  return "protection";
}
