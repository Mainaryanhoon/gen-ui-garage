export interface VariantOption {
  id: string;
  name: string;
  hex?: string;
  ex_showroom_inr: number;
  image_url?: string;
}

export interface BikeOption {
  id: string;
  name: string;
  category: string;
  std_seat_height_mm: number;
  min_seat_height_mm?: number;
  hero_image_url?: string;
  variants: VariantOption[];
}

export interface AccessoryOption {
  id: string;
  sku?: string;
  name: string;
  price_inr: number;
  compatible_bike_ids: string[];
  functional_tags?: string[];
}

export function resolveBikePhoto(bike: BikeOption, variantId?: string): string {
  const matched =
    bike.variants.find((v) => v.id === variantId) ?? bike.variants[0];
  return matched?.image_url || bike.hero_image_url || "";
}

/**
 * Matches colour commands like "black", "hanle black", "stealth black", "white", "red", etc.
 * strictly within the ACTIVE bike's own variants (never another bike's variant).
 */
export function matchVariantForColorQuery(
  bike: BikeOption,
  query: string,
  currentVariantId?: string
): { variant: VariantOption; matchedByKeyword: boolean } {
  const q = query.toLowerCase();
  const variants = bike.variants;
  if (!variants.length) {
    throw new Error(`Bike ${bike.id} has no variants`);
  }

  // 1. Direct variant name or id match on the active bike
  for (const v of variants) {
    const vName = v.name.toLowerCase();
    const vId = v.id.toLowerCase().replace(/-/g, " ");
    if (q.includes(vName) || (vId.length > 2 && q.includes(vId))) {
      return { variant: v, matchedByKeyword: true };
    }
  }

  // 2. Colour family matching ("black", "dark", "white", "blue", "red", "green", "brown", "grey", "gold", "silver")
  const colourFamilies: Array<{ words: string[]; hints: string[] }> = [
    { words: ["black", "dark", "stealth", "hanle", "mana"], hints: ["black", "stealth", "hanle", "mana", "dark"] },
    { words: ["white", "kamet", "boardwalk", "signature"], hints: ["white", "kamet", "boardwalk", "signature"] },
    { words: ["blue", "twilight", "brava", "force blue", "slate", "poppy", "teal"], hints: ["blue", "twilight", "brava", "slate", "poppy", "teal"] },
    { words: ["red", "apex red", "madras", "redditch", "two four nine"], hints: ["red", "madras", "redditch", "four nine"] },
    { words: ["green", "trail green", "apex green", "gorkha", "emerald", "halcyon"], hints: ["green", "gorkha", "emerald", "halcyon"] },
    { words: ["brown", "kaza", "bronze", "medallion", "peix", "sand", "commando"], hints: ["brown", "kaza", "bronze", "medallion", "peix", "sand", "commando"] },
    { words: ["gold", "golden", "honey", "wild honey", "orange"], hints: ["gold", "golden", "honey", "orange"] },
    { words: ["grey", "gray", "force grey", "gun", "gunmetal", "smoke", "silver", "chrome", "ash", "shadow"], hints: ["grey", "gray", "gun", "smoke", "silver", "chrome", "ash", "shadow"] },
  ];

  for (const fam of colourFamilies) {
    if (fam.words.some((w) => new RegExp(`\\b${w}\\b`, "i").test(q))) {
      const hit = variants.find((v) =>
        fam.hints.some((h) => v.name.toLowerCase().includes(h) || v.id.toLowerCase().includes(h))
      );
      if (hit) {
        return { variant: hit, matchedByKeyword: true };
      }
    }
  }

  const fallback =
    variants.find((v) => v.id === currentVariantId) ?? variants[0];
  return { variant: fallback, matchedByKeyword: false };
}

/**
 * Always returns ALL compatible accessories for the active bike, plus smart pre-selected IDs.
 */
export function buildAccessorySelectionForBike(params: {
  bike: BikeOption;
  accessories: AccessoryOption[];
  destination?: string;
  travelMonth?: string;
  riderHeight?: string;
  pillion?: string;
  existingSelectedIds?: string[];
}): {
  compatibleAccessories: AccessoryOption[];
  smartSelectedIds: string[];
} {
  const {
    bike,
    accessories,
    destination = "",
    travelMonth = "",
    riderHeight = "",
    pillion = "solo",
    existingSelectedIds = [],
  } = params;

  const compatible = accessories.filter((a) =>
    a.compatible_bike_ids.includes(bike.id)
  );

  // Preserve valid compatible accessories if already selected for this bike
  const validExisting = existingSelectedIds.filter((id) =>
    compatible.some((c) => c.id === id)
  );
  if (validExisting.length > 0) {
    return {
      compatibleAccessories: compatible,
      smartSelectedIds: validExisting,
    };
  }

  const tripText = `${destination} ${travelMonth}`.toLowerCase();
  const isTouring =
    /spiti|ladakh|leh|manali|zanskar|goa|konkan|highway|tour|mountain|pass/.test(
      tripText
    ) || bike.category.toLowerCase() === "adventure";
  const needsPillion = /pillion|passenger|two|2-up|occasional|frequent/.test(pillion.toLowerCase());
  const isShort = /5\s*'\s*[0-3]|150|152|155|157|160|short|low/.test(
    riderHeight.toLowerCase()
  );

  const picks: string[] = [];
  for (const acc of compatible) {
    const tags = new Set(acc.functional_tags ?? []);
    if (isShort && tags.has("ergonomics_short_rider")) picks.push(acc.id);
    if (needsPillion && tags.has("pillion_comfort")) picks.push(acc.id);
    if (isTouring && (tags.has("luggage_touring") || tags.has("protection"))) {
      picks.push(acc.id);
    }
  }

  // Ensure at least 1-2 relevant accessories are selected for any bike
  if (picks.length === 0 && compatible.length > 0) {
    picks.push(compatible[0].id);
    if (compatible.length > 1) picks.push(compatible[1].id);
  }

  return {
    compatibleAccessories: compatible,
    smartSelectedIds: Array.from(new Set(picks)).slice(0, 4),
  };
}
