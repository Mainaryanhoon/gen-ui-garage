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

const DEFAULT_COORDS: Record<HotspotZone, HotspotCoord> = {
  cockpit: { x: 63, y: 27, label: "Cockpit" },
  seating: { x: 45, y: 45, label: "Seating" },
  luggage: { x: 26, y: 44, label: "Luggage" },
  protection: { x: 58, y: 60, label: "Protection" },
  footControls: { x: 48, y: 67, label: "Foot Controls" },
  exhaust: { x: 36, y: 66, label: "Exhaust" },
};

const MODEL_OVERRIDES: Record<string, Partial<Record<HotspotZone, Partial<HotspotCoord>>>> = {
  "himalayan-450": {
    cockpit: { x: 64, y: 24 },
    seating: { x: 44, y: 46 },
    luggage: { x: 29, y: 46 },
    protection: { x: 59, y: 58 },
    exhaust: { x: 37, y: 65 },
  },
  "classic-350": {
    cockpit: { x: 61, y: 26 },
    seating: { x: 45, y: 43 },
    luggage: { x: 28, y: 48 },
    protection: { x: 56, y: 62 },
    exhaust: { x: 36, y: 68 },
  },
  "scram-440": {
    cockpit: { x: 62, y: 26 },
    seating: { x: 45, y: 44 },
    luggage: { x: 29, y: 46 },
    protection: { x: 57, y: 60 },
  },
  "guerrilla-450": {
    cockpit: { x: 62, y: 27 },
    seating: { x: 45, y: 45 },
    luggage: { x: 29, y: 47 },
    protection: { x: 57, y: 61 },
  },
  "bear-650": {
    cockpit: { x: 62, y: 26 },
    seating: { x: 44, y: 43 },
    luggage: { x: 28, y: 46 },
    protection: { x: 57, y: 61 },
  },
};

export function getZoneCoord(bikeId: string, zone: HotspotZone): HotspotCoord {
  return { ...DEFAULT_COORDS[zone], ...(MODEL_OVERRIDES[bikeId]?.[zone] ?? {}) };
}

/** @deprecated Use getZoneCoord — kept for existing imports */
export function zoneCoordForBike(zone: HotspotZone, bikeId?: string): HotspotCoord {
  return getZoneCoord(bikeId ?? "", zone);
}

export const ZONE_COORDS = DEFAULT_COORDS;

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