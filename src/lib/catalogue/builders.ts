import {
  formatPillionLabel,
  formatStyleLabel,
  formatTitleCase,
} from "@/lib/formatTitleCase";
import { buildAccessorySelectionForBike } from "@/lib/garage/smartRecommendations";
import {
  BookingCardProps,
  CalculatorCardProps,
  Catalogue,
  ComparisonBikeItem,
  ComparisonCardProps,
  ConfigCardProps,
  GarageSessionState,
  HandoffBriefProps,
  OnRoadBreakdown,
  RiderContext,
} from "@/lib/schemas/garage";

export type ComparisonSessionHint = Pick<
  GarageSessionState,
  "rankedBikeIds" | "recommendedBikeId"
>;

export interface BtrReadinessSnapshot {
  bikeName: string;
  variantName: string;
  totalOnRoadInr: number;
  monthlyEmiInr: number;
  tenureMonths: number;
  aprPct: number;
  bayLabel: string;
  dealerId: string;
  day: "Saturday";
  slot: string;
}

export function findNearestSaturdayBay(
  catalogue: Catalogue,
  selectedDealerId: string | null
): { dealer: Catalogue["dealers"][number]; slot: string } {
  const saturdayDealers = catalogue.dealers.filter((d) => (d.slots.Saturday?.length ?? 0) > 0);
  const preferred =
    saturdayDealers.find((d) => d.id === selectedDealerId) ??
    saturdayDealers.find((d) => d.id === "dealer-b") ??
    saturdayDealers[0] ??
    catalogue.dealers[0];
  const slot = preferred?.slots.Saturday?.[0] ?? "10:30 AM";
  return { dealer: preferred, slot };
}

export function buildBtrReadiness(
  catalogue: Catalogue,
  rider: RiderContext,
  state: GarageSessionState
): BtrReadinessSnapshot {
  const calc = buildCalculatorProps(catalogue, rider, state);
  const { dealer, slot } = findNearestSaturdayBay(catalogue, state.selectedDealerId);
  return {
    bikeName: calc.bikeName,
    variantName: calc.variantName,
    totalOnRoadInr: calc.breakdown.totalOnRoadInr,
    monthlyEmiInr: calc.monthlyEmiInr,
    tenureMonths: calc.tenureMonths,
    aprPct: calc.aprPct,
    bayLabel: `${dealer.name} · Sat ${slot}`,
    dealerId: dealer.id,
    day: "Saturday",
    slot,
  };
}

export function formatInr(amount: number): string {
  return `₹${Math.round(amount).toLocaleString("en-IN")}`;
}

export function createColdRiderContext(catalogue: Catalogue): RiderContext {
  return {
    riderName: "Rider",
    city: catalogue.city,
    style: "open",
    budgetOnRoadInr: 450000,
    destination: "Open riding",
    travelMonth: "Flexible",
    riderHeight: "Standard",
    pillion: "solo",
  };
}

/** Cold / API sessions — no Priya Himalayan + Spiti accessory bundle. */
export function createNeutralInitialSessionState(
  catalogue: Catalogue,
  discoveryStep = 0
): GarageSessionState {
  const bike =
    catalogue.bikes.find((b) => b.id === "classic-350") ?? catalogue.bikes[0];
  const minVar = [...bike.variants].sort((a, b) => a.ex_showroom_inr - b.ex_showroom_inr)[0];
  return {
    selectedBikeId: bike.id,
    selectedVariantId: minVar.id,
    selectedAccessoryIds: [],
    downPaymentPct: catalogue.financeRules.defaultDownPaymentPct,
    downPaymentInr: null,
    tenureMonths: catalogue.financeRules.defaultTenureMonths,
    selectedDealerId: catalogue.dealers[0]?.id ?? null,
    selectedDay: "Saturday",
    selectedSlot: catalogue.dealers[0]?.slots.Saturday[0] ?? null,
    bookingReference: null,
    discoveryStep,
    bikeLockedByUser: false,
    variantLockedByUser: false,
    firstUserPrompt: null,
  };
}

/** Priya `?persona=priya` hand-off — preset Himalayan build from catalogue. */
export function createInitialSessionState(
  catalogue: Catalogue,
  discoveryStep = 0
): GarageSessionState {
  return {
    selectedBikeId: catalogue.demoPreset.defaultBikeId,
    selectedVariantId: catalogue.demoPreset.defaultVariantId,
    selectedAccessoryIds: [...catalogue.demoPreset.defaultAccessoryIds],
    downPaymentPct: catalogue.financeRules.defaultDownPaymentPct,
    downPaymentInr: null,
    tenureMonths: catalogue.financeRules.defaultTenureMonths,
    selectedDealerId: catalogue.dealers[0]?.id ?? null,
    selectedDay: "Saturday",
    selectedSlot: catalogue.dealers[0]?.slots.Saturday[0] ?? null,
    bookingReference: null,
    discoveryStep,
    bikeLockedByUser: false,
    variantLockedByUser: false,
    firstUserPrompt: null,
  };
}

export function riderHeightAtOrBelow55(height: string): boolean {
  return height === "5'3\"" || height === "5'4\"" || height === "5'5\"";
}

export function isHighAltitudeTrip(rider: RiderContext): boolean {
  const dest = rider.destination.toLowerCase();
  const style = rider.style.toLowerCase();
  return (
    dest.includes("spiti") ||
    dest.includes("ladakh") ||
    dest.includes("leh") ||
    dest.includes("himalaya") ||
    style.includes("adventure") ||
    style.includes("high-altitude")
  );
}

export function isCoastalOrHighwayTrip(rider: RiderContext): boolean {
  const dest = rider.destination.toLowerCase();
  const style = rider.style.toLowerCase();
  return (
    dest.includes("konkan") ||
    dest.includes("goa") ||
    dest.includes("ecr") ||
    dest.includes("highway") ||
    dest.includes("coast") ||
    style.includes("roadster") ||
    style.includes("cruis")
  );
}

export function isCityCommuteTrip(rider: RiderContext): boolean {
  const dest = rider.destination.toLowerCase();
  const style = rider.style.toLowerCase();
  return (
    dest.includes("daily") ||
    dest.includes("city") ||
    dest.includes("commute") ||
    dest.includes("day basis") ||
    dest.includes("traffic") ||
    style.includes("commute") ||
    style.includes("daily")
  );
}

export function isWeekendOrHighwayTrip(rider: RiderContext): boolean {
  const dest = rider.destination.toLowerCase();
  const style = rider.style.toLowerCase();
  return (
    isCoastalOrHighwayTrip(rider) ||
    dest.includes("weekend") ||
    style.includes("weekend")
  );
}

export function parseRiderHeightInches(height: string): number | null {
  const compact = height.replace(/[’′]/g, "'");
  const feetInch = compact.match(/(\d)\s*'\s*(\d{1,2})/);
  if (feetInch) return Number(feetInch[1]) * 12 + Number(feetInch[2]);
  const feetOnly = compact.match(/(\d)\s*(?:ft|feet|foot)\b/i);
  if (feetOnly) return Number(feetOnly[1]) * 12;
  return null;
}

export function isShortRiderReach(rider: RiderContext): boolean {
  const inches = parseRiderHeightInches(rider.riderHeight);
  if (inches != null) return inches <= 64;
  const h = rider.riderHeight.toLowerCase();
  return h.includes("5'0") || h.includes("5'1") || h.includes("5'2") || h.includes("5'3") || h.includes("5'4") || h.includes("short");
}

export function isTallRiderReach(rider: RiderContext): boolean {
  const inches = parseRiderHeightInches(rider.riderHeight);
  if (inches != null) return inches >= 70;
  const h = rider.riderHeight.toLowerCase();
  return (
    h.includes("5'10") ||
    h.includes("5'11") ||
    h.includes("6'") ||
    h.includes("6 feet") ||
    h.includes("6 ft") ||
    h.includes("tall")
  );
}

export function rankBikesForRider(
  catalogue: Catalogue,
  rider: RiderContext
): { rankedBikeIds: string[]; recommendedBikeId: string } {
  const highAlt = isHighAltitudeTrip(rider);
  const city = isCityCommuteTrip(rider);
  const weekend = isWeekendOrHighwayTrip(rider);
  const shortRider = isShortRiderReach(rider);
  const tallRider = isTallRiderReach(rider);

  const scored = catalogue.bikes.map((bike) => {
    const lowest = [...bike.variants].sort((a, b) => a.ex_showroom_inr - b.ex_showroom_inr)[0];
    const onRoad = computeOnRoadBreakdown(catalogue, lowest.ex_showroom_inr, 0, rider.city);
    const withinBudget = onRoad.totalOnRoadInr <= rider.budgetOnRoadInr;
    let score = withinBudget ? 40 : -1000;
    score -= onRoad.totalOnRoadInr / 100000;

    if (highAlt) {
      if (bike.id === "himalayan-450") score += 120;
      else if (bike.terrain_tags.includes("high-altitude")) score += 40;
      else if (bike.id === "bear-650") score += 25;
      else if (bike.id === "guerrilla-450") score -= 8;
    } else if (city || (shortRider && !tallRider)) {
      if (bike.id === "guerrilla-450") score += 110;
      else if (bike.id === "classic-350") score += 78;
      else if (bike.id === "scram-440") score += 72;
      else if (bike.id === "himalayan-450") score += 18;
      else if (bike.id === "bear-650") score -= 15;
      if (bike.std_seat_height_mm <= 800) score += 18;
      if (bike.kerb_weight_kg <= 195) score += 12;
      if (bike.terrain_tags.includes("city")) score += 10;
    }

    if (tallRider && (weekend || !city)) {
      if (bike.id === "bear-650") score += 95;
      if (bike.id === "himalayan-450") score += 88;
      if (bike.id === "guerrilla-450") score += 35;
    } else if (weekend && !highAlt && !shortRider) {
      if (bike.id === "himalayan-450") score += 55;
      if (bike.id === "bear-650") score += 50;
      if (bike.id === "guerrilla-450") score += 40;
    }

    return { bikeId: bike.id, score, withinBudget };
  });

  scored.sort((a, b) => {
    if (a.withinBudget !== b.withinBudget) return a.withinBudget ? -1 : 1;
    return b.score - a.score;
  });
  const rankedBikeIds = scored.map((s) => s.bikeId);
  const inBudget = scored.find((s) => s.withinBudget);
  const recommendedBikeId =
    inBudget?.bikeId ?? rankedBikeIds[0] ?? catalogue.bikes[0].id;
  return { rankedBikeIds, recommendedBikeId };
}

/** Re-order ranked ids so every within-budget bike precedes over-budget bikes. */
export function orderRankedBikeIdsBudgetFirst(
  catalogue: Catalogue,
  rider: RiderContext,
  rankedBikeIds: string[]
): string[] {
  const cap = rider.budgetOnRoadInr;
  const within = (bikeId: string) => {
    const bike = catalogue.bikes.find((b) => b.id === bikeId);
    if (!bike) return false;
    const minVar = [...bike.variants].sort((a, b) => a.ex_showroom_inr - b.ex_showroom_inr)[0];
    const onRoad = computeOnRoadBreakdown(catalogue, minVar.ex_showroom_inr, 0, rider.city);
    return onRoad.totalOnRoadInr <= cap;
  };
  const inCap = rankedBikeIds.filter((id) => within(id));
  const overCap = rankedBikeIds.filter((id) => !within(id));
  return [...inCap, ...overCap];
}

/** Align BTR bar / header build with #1 ranked fit when current selection is missing, over budget, or not top. */
export function syncActiveBuildToTopFit(
  catalogue: Catalogue,
  rider: RiderContext,
  state: GarageSessionState
): GarageSessionState {
  const ranking = rankBikesForRider(catalogue, rider);
  const rankedBikeIds = orderRankedBikeIdsBudgetFirst(
    catalogue,
    rider,
    state.rankedBikeIds && state.rankedBikeIds.length > 0
      ? state.rankedBikeIds
      : ranking.rankedBikeIds
  );
  const recommendedBikeId = ranking.recommendedBikeId ?? rankedBikeIds[0] ?? ranking.recommendedBikeId;

  const topBike = catalogue.bikes.find((b) => b.id === recommendedBikeId);
  if (!topBike) {
    return { ...state, rankedBikeIds, recommendedBikeId };
  }

  const cap = rider.budgetOnRoadInr;
  const lowestOnRoadForBike = (bikeId: string) => {
    const bike = catalogue.bikes.find((b) => b.id === bikeId);
    if (!bike) return { withinBudget: false };
    const minVar = [...bike.variants].sort((a, b) => a.ex_showroom_inr - b.ex_showroom_inr)[0];
    const onRoad = computeOnRoadBreakdown(catalogue, minVar.ex_showroom_inr, 0, rider.city);
    return { withinBudget: onRoad.totalOnRoadInr <= cap, minVar };
  };

  const currentEntry = state.selectedBikeId
    ? lowestOnRoadForBike(state.selectedBikeId)
    : null;

  const shouldSync =
    !currentEntry ||
    !currentEntry.withinBudget ||
    state.selectedBikeId !== recommendedBikeId;

  if (state.bikeLockedByUser) {
    return { ...state, rankedBikeIds, recommendedBikeId };
  }

  if (!shouldSync) {
    return { ...state, rankedBikeIds, recommendedBikeId };
  }

  const { minVar } = lowestOnRoadForBike(recommendedBikeId);
  const rec = buildAccessorySelectionForBike({
    bike: topBike,
    accessories: catalogue.accessories,
    destination: rider.destination,
    travelMonth: rider.travelMonth,
    riderHeight: rider.riderHeight,
    pillion: rider.pillion,
  });

  const keepLockedVariant =
    state.variantLockedByUser &&
    state.selectedBikeId === topBike.id &&
    topBike.variants.some((v) => v.id === state.selectedVariantId);

  return {
    ...state,
    rankedBikeIds,
    recommendedBikeId,
    selectedBikeId: topBike.id,
    selectedVariantId: keepLockedVariant
      ? state.selectedVariantId
      : minVar?.id ?? topBike.variants[0].id,
    selectedAccessoryIds: rec.smartSelectedIds,
  };
}

export function computeOnRoadBreakdown(
  catalogue: Catalogue,
  exShowroomInr: number,
  accessoriesInr = 0,
  city?: string
): OnRoadBreakdown {
  const activeCity = city && catalogue.cityRulesByCity?.[city] ? city : catalogue.city;
  const rules = catalogue.cityRulesByCity?.[activeCity] ?? catalogue.onRoadRules;
  const rtoInr = Math.round(exShowroomInr * rules.rtoRate);
  return {
    city: rules.city,
    exShowroomInr,
    rtoInr,
    insuranceInr: rules.insuranceEstimate,
    handlingInr: rules.handlingFee,
    accessoriesInr,
    totalOnRoadInr: exShowroomInr + rtoInr + rules.insuranceEstimate + rules.handlingFee + accessoriesInr,
  };
}

export function computeEmiBreakdown(params: {
  onRoadInr: number;
  downPaymentInr?: number;
  downPaymentPercent?: number;
  tenureMonths: number;
  aprPercent?: number;
  maxDownPaymentPct?: number;
}) {
  const apr = params.aprPercent ?? 9.5;
  const maxDpFrac = params.maxDownPaymentPct ?? 0.85;
  const rawDown =
    typeof params.downPaymentInr === "number" && params.downPaymentInr > 0
      ? params.downPaymentInr
      : Math.round(
          (params.onRoadInr * (params.downPaymentPercent ?? 20)) / 100
        );

  const clampedDown = Math.min(
    Math.max(rawDown, Math.round(params.onRoadInr * 0.1)),
    Math.round(params.onRoadInr * maxDpFrac)
  );
  const effectivePercent =
    params.onRoadInr > 0
      ? Number(((clampedDown / params.onRoadInr) * 100).toFixed(1))
      : 0;
  const principalInr = Math.max(0, params.onRoadInr - clampedDown);
  const monthlyRate = apr / 12 / 100;
  const n = Math.min(60, Math.max(6, Math.round(params.tenureMonths)));
  const monthlyEmiInr =
    principalInr === 0
      ? 0
      : monthlyRate === 0
        ? Math.round(principalInr / n)
        : Math.round(
            (principalInr * monthlyRate * Math.pow(1 + monthlyRate, n)) /
              (Math.pow(1 + monthlyRate, n) - 1)
          );
  const totalPayableInr = monthlyEmiInr * n;
  const totalInterestInr = Math.max(0, totalPayableInr - principalInr);

  return {
    onRoadInr: params.onRoadInr,
    downPaymentInr: clampedDown,
    downPaymentPct: effectivePercent / 100,
    downPaymentPercent: effectivePercent,
    principalInr,
    loanPrincipalInr: principalInr,
    tenureMonths: n,
    aprPercent: apr,
    monthlyEmiInr,
    totalInterestInr,
    totalPayableInr,
  };
}

export function computeEmi(
  totalOnRoadInr: number,
  downPaymentPct: number,
  tenureMonths: number,
  aprPct: number,
  maxDownPaymentPct = 0.85
) {
  const breakdown = computeEmiBreakdown({
    onRoadInr: totalOnRoadInr,
    downPaymentPercent: downPaymentPct * 100,
    tenureMonths,
    aprPercent: aprPct,
    maxDownPaymentPct,
  });
  return {
    downPaymentPct: breakdown.downPaymentPct,
    downPaymentInr: breakdown.downPaymentInr,
    loanPrincipalInr: breakdown.loanPrincipalInr,
    tenureMonths: breakdown.tenureMonths,
    monthlyEmiInr: breakdown.monthlyEmiInr,
    totalInterestInr: breakdown.totalInterestInr,
    totalPayableInr: breakdown.totalPayableInr,
  };
}

export interface BikeEmiOptionRow {
  bikeId: string;
  bikeName: string;
  startingOnRoadMumbaiInr: number;
  downPaymentInr: number;
  tenureMonths: number;
  monthlyEmiInr: number;
}

/** Grounded EMI across all catalogue bikes for a tenure + down payment (INR or %). */
export function buildAllBikeEmiOptions(
  catalogue: Catalogue,
  opts: {
    tenureMonths: number;
    downPaymentInr?: number;
    downPaymentPct?: number;
  }
): BikeEmiOptionRow[] {
  const apr = catalogue.financeRules.defaultInterestRateApr;
  const maxDp = catalogue.financeRules.maxDownPaymentPct;
  const tenure = Math.min(60, Math.max(6, Math.round(opts.tenureMonths)));

  return catalogue.bikes.map((b) => {
    const minVar = [...b.variants].sort((a, b) => a.ex_showroom_inr - b.ex_showroom_inr)[0];
    const onRoad = computeOnRoadBreakdown(catalogue, minVar.ex_showroom_inr, 0, catalogue.city);
    const dpPct = opts.downPaymentPct ?? catalogue.financeRules.defaultDownPaymentPct;
    const emi =
      typeof opts.downPaymentInr === "number"
        ? computeEmiBreakdown({
            onRoadInr: onRoad.totalOnRoadInr,
            downPaymentInr: opts.downPaymentInr,
            tenureMonths: tenure,
            aprPercent: apr,
            maxDownPaymentPct: maxDp,
          })
        : computeEmi(onRoad.totalOnRoadInr, dpPct, tenure, apr, maxDp);
    return {
      bikeId: b.id,
      bikeName: b.name,
      startingOnRoadMumbaiInr: onRoad.totalOnRoadInr,
      downPaymentInr: emi.downPaymentInr,
      tenureMonths: emi.tenureMonths,
      monthlyEmiInr: emi.monthlyEmiInr,
    };
  });
}

export function buildComparisonProps(
  catalogue: Catalogue,
  rider: RiderContext,
  filterBikeIds?: string[],
  sessionHint?: ComparisonSessionHint
): ComparisonCardProps {
  const targetBikes =
    filterBikeIds && filterBikeIds.length > 0
      ? catalogue.bikes.filter((b) => filterBikeIds.includes(b.id))
      : catalogue.bikes;

  const rankMeta = rankBikesForRider(catalogue, rider);
  const rawRanking =
    sessionHint?.rankedBikeIds && sessionHint.rankedBikeIds.length > 0
      ? sessionHint.rankedBikeIds
      : rankMeta.rankedBikeIds;
  const ranking = orderRankedBikeIdsBudgetFirst(catalogue, rider, rawRanking);
  const lowestOnRoadInr = (bikeId: string) => {
    const bike = catalogue.bikes.find((b) => b.id === bikeId);
    if (!bike) return Infinity;
    const minVar = [...bike.variants].sort((a, b) => a.ex_showroom_inr - b.ex_showroom_inr)[0];
    return computeOnRoadBreakdown(catalogue, minVar.ex_showroom_inr, 0, rider.city).totalOnRoadInr;
  };
  const anyInBudget = catalogue.bikes.some(
    (b) => lowestOnRoadInr(b.id) <= rider.budgetOnRoadInr
  );
  let recommendedBikeId = rankMeta.recommendedBikeId ?? ranking[0] ?? targetBikes[0]?.id;
  if (sessionHint?.recommendedBikeId && ranking.includes(sessionHint.recommendedBikeId)) {
    const hintInBudget = lowestOnRoadInr(sessionHint.recommendedBikeId) <= rider.budgetOnRoadInr;
    if (!anyInBudget || hintInBudget) {
      recommendedBikeId = sessionHint.recommendedBikeId;
    }
  }
  if (anyInBudget && lowestOnRoadInr(recommendedBikeId) > rider.budgetOnRoadInr) {
    recommendedBikeId =
      ranking.find((id) => lowestOnRoadInr(id) <= rider.budgetOnRoadInr) ?? recommendedBikeId;
  }

  const isSpitiOrAdv = isHighAltitudeTrip(rider);
  const isHighway = isCoastalOrHighwayTrip(rider);
  const isCity = isCityCommuteTrip(rider);
  const shortRider = isShortRiderReach(rider);

  const items: ComparisonBikeItem[] = targetBikes.map((bike) => {
    const lowestVariant = [...bike.variants].sort((a, b) => a.ex_showroom_inr - b.ex_showroom_inr)[0];
    const onRoad = computeOnRoadBreakdown(catalogue, lowestVariant.ex_showroom_inr, 0, rider.city);
    const withinBudget = onRoad.totalOnRoadInr <= rider.budgetOnRoadInr;
    const budgetDeltaInr = rider.budgetOnRoadInr - onRoad.totalOnRoadInr;

    const fitNotes: string[] = [];
    if (bike.id === "himalayan-450" && isSpitiOrAdv) {
      fitNotes.push(
        `Sherpa 450 liquid-cooled FI, ${bike.ground_clearance_mm}mm clearance & ${bike.fuel_tank_l}L tank for ${rider.destination} passes & water crossings`
      );
    } else if (bike.terrain_tags.includes("high-altitude") && isSpitiOrAdv) {
      fitNotes.push(`Built for ${rider.destination} altitude & rough tarmac (${bike.ground_clearance_mm}mm clearance)`);
    } else if (isHighway && bike.terrain_tags.includes("highway")) {
      fitNotes.push(`${bike.power_ps} PS / ${bike.torque_nm} Nm with ${bike.fuel_tank_l}L tank for relaxed ${rider.destination} highway cruising`);
    } else if (isCity && bike.terrain_tags.includes("city")) {
      fitNotes.push(`${bike.kerb_weight_kg}kg kerb weight & tractable ${bike.torque_nm} Nm torque for nimble city traffic`);
    } else if (bike.ground_clearance_mm >= 200) {
      fitNotes.push(`${bike.ground_clearance_mm}mm clearance handles broken tarmac & light trails`);
    } else {
      fitNotes.push(`${bike.ground_clearance_mm}mm clearance — tuned for paved roads & urban flow`);
    }

    if (bike.min_seat_height_mm < bike.std_seat_height_mm) {
      fitNotes.push(
        shortRider
          ? `Low Ride Seat drops reach from ${bike.std_seat_height_mm}mm to ${bike.min_seat_height_mm}mm for ${rider.riderHeight} confidence`
          : `Adjustable ${bike.std_seat_height_mm}mm saddle (drops to ${bike.min_seat_height_mm}mm with Low Ride Seat)`
      );
    } else {
      fitNotes.push(`${bike.std_seat_height_mm}mm standover seat height`);
    }

    if (bike.pillion_comfort_rating >= 4) {
      fitNotes.push(
        rider.pillion !== "solo"
          ? `Supportive two-up ergonomics for ${rider.pillion} pillion rides`
          : "Long-haul touring saddle & grab-rail geometry"
      );
    } else {
      fitNotes.push("Compact pillion perch suited to shorter hops");
    }

    return {
      bikeId: bike.id,
      name: bike.name,
      category: bike.category,
      heroImageUrl: bike.hero_image_url,
      startingExShowroomInr: lowestVariant.ex_showroom_inr,
      startingOnRoadInr: onRoad.totalOnRoadInr,
      withinBudget,
      budgetDeltaInr,
      engineCc: bike.engine_cc,
      powerPs: bike.power_ps,
      torqueNm: bike.torque_nm,
      kerbWeightKg: bike.kerb_weight_kg,
      groundClearanceMm: bike.ground_clearance_mm,
      fuelTankL: bike.fuel_tank_l,
      stdSeatHeightMm: bike.std_seat_height_mm,
      minSeatHeightMm: bike.min_seat_height_mm,
      pillionComfortRating: bike.pillion_comfort_rating,
      fitNotes,
      recommended: false,
    };
  });

  items.sort((a, b) => {
    if (a.withinBudget !== b.withinBudget) return a.withinBudget ? -1 : 1;
    const ai = ranking.indexOf(a.bikeId);
    const bi = ranking.indexOf(b.bikeId);
    const aRank = ai === -1 ? 99 : ai;
    const bRank = bi === -1 ? 99 : bi;
    if (aRank !== bRank) return aRank - bRank;
    return a.startingOnRoadInr - b.startingOnRoadInr;
  });
  const recIdx = items.findIndex((i) => i.bikeId === recommendedBikeId);
  if (recIdx > 0) {
    const [rec] = items.splice(recIdx, 1);
    items.unshift(rec);
  }
  items.forEach((item, idx) => {
    item.recommended = idx === 0;
  });

  const hasNamedRider = rider.riderName && rider.riderName !== "Rider";
  const weekendStyle =
    isWeekendOrHighwayTrip(rider) || rider.style === "roadster" || rider.style === "open";
  const title =
    isSpitiOrAdv && rider.destination !== "Open riding"
      ? `${formatTitleCase(rider.destination)} Lineup`
      : weekendStyle && rider.destination === "Open riding"
        ? `${formatStyleLabel(rider.style === "open" ? "roadster" : rider.style)} Lineup`
        : `${rider.city} Motorcycle Lineup`;
  const detailParts: string[] = [];
  if (rider.riderHeight && rider.riderHeight !== "Standard") {
    detailParts.push(rider.riderHeight);
  }
  if (rider.pillion && rider.pillion !== "solo") {
    detailParts.push(formatPillionLabel(rider.pillion));
  }
  if (rider.travelMonth && rider.travelMonth !== "Flexible") {
    detailParts.push(rider.travelMonth);
  }
  const detailSuffix = detailParts.length ? ` (${detailParts.join(", ")})` : "";
  const subtitle = hasNamedRider
    ? `Tailored for ${rider.riderName} · ${rider.city} on-road estimates${detailSuffix}`
    : `${rider.city} on-road estimates · ${rider.destination}${detailSuffix}`;

  return {
    title,
    subtitle,
    city: rider.city,
    budgetOnRoadInr: rider.budgetOnRoadInr,
    items,
  };
}

export function buildConfigProps(
  catalogue: Catalogue,
  rider: RiderContext,
  state: GarageSessionState
): ConfigCardProps {
  const bike = catalogue.bikes.find((b) => b.id === state.selectedBikeId) ?? catalogue.bikes[0];
  const selectedVariant =
    bike.variants.find((v) => v.id === state.selectedVariantId) ?? bike.variants[0];
  const compatibleAccessories = catalogue.accessories.filter((a) =>
    a.compatible_bike_ids.includes(bike.id)
  );
  const validSelectedAccIds = state.selectedAccessoryIds.filter((id) =>
    compatibleAccessories.some((a) => a.id === id)
  );
  const accessoriesInr = validSelectedAccIds.reduce((sum, id) => {
    const acc = compatibleAccessories.find((a) => a.id === id);
    return sum + (acc ? acc.price_inr : 0);
  }, 0);

  const breakdown = computeOnRoadBreakdown(
    catalogue,
    selectedVariant.ex_showroom_inr,
    accessoriesInr,
    rider.city
  );

  const hasLowSeat = validSelectedAccIds.some((id) => id.includes("low"));
  const effectiveSeat = hasLowSeat ? bike.min_seat_height_mm : bike.std_seat_height_mm;
  const shortRider = isShortRiderReach(rider);

  let ergonomicsNote = `Seat height is ${bike.std_seat_height_mm}mm with ${bike.ground_clearance_mm}mm ground clearance.`;
  if (bike.min_seat_height_mm < bike.std_seat_height_mm) {
    ergonomicsNote = hasLowSeat
      ? `Low Ride Seat fitted (${effectiveSeat}mm) — confident flat-foot reach for ${rider.riderHeight} riders on uneven mountain stops.`
      : shortRider
      ? `Standard seat is ${bike.std_seat_height_mm}mm. Add the ${bike.min_seat_height_mm}mm Low Ride Seat for ${rider.riderHeight} footing on loose gravel.`
      : `Standard seat is ${bike.std_seat_height_mm}mm (optional ${bike.min_seat_height_mm}mm Low Ride Seat available).`;
  }

  return {
    bike,
    selectedVariant,
    compatibleAccessories,
    selectedAccessoryIds: validSelectedAccIds,
    breakdown,
    budgetOnRoadInr: rider.budgetOnRoadInr,
    withinBudget: breakdown.totalOnRoadInr <= rider.budgetOnRoadInr,
    ergonomicsNote,
  };
}

export function buildCalculatorProps(
  catalogue: Catalogue,
  rider: RiderContext,
  state: GarageSessionState
): CalculatorCardProps {
  const cfg = buildConfigProps(catalogue, rider, state);
  const finance = computeEmiBreakdown({
    onRoadInr: cfg.breakdown.totalOnRoadInr,
    downPaymentInr: state.downPaymentInr ?? undefined,
    downPaymentPercent:
      state.downPaymentInr == null ? state.downPaymentPct * 100 : undefined,
    tenureMonths: state.tenureMonths,
    aprPercent: catalogue.financeRules.defaultInterestRateApr,
    maxDownPaymentPct: catalogue.financeRules.maxDownPaymentPct,
  });

  return {
    bikeId: cfg.bike.id,
    bikeName: cfg.bike.name,
    variantName: cfg.selectedVariant.name,
    imageUrl: cfg.selectedVariant.image_url,
    breakdown: cfg.breakdown,
    aprPct: catalogue.financeRules.defaultInterestRateApr,
    minDownPaymentPct: catalogue.financeRules.minDownPaymentPct,
    maxDownPaymentPct: catalogue.financeRules.maxDownPaymentPct,
    downPaymentPct: finance.downPaymentPct,
    downPaymentInr: finance.downPaymentInr,
    loanPrincipalInr: finance.loanPrincipalInr,
    tenureMonths: finance.tenureMonths,
    allowedTenuresMonths: catalogue.financeRules.allowedTenuresMonths,
    monthlyEmiInr: finance.monthlyEmiInr,
    totalInterestInr: finance.totalInterestInr,
    totalPayableInr: finance.totalPayableInr,
  };
}

export function buildBookingProps(
  catalogue: Catalogue,
  rider: RiderContext,
  state: GarageSessionState
): BookingCardProps {
  const cfg = buildConfigProps(catalogue, rider, state);
  const selectedDealer =
    catalogue.dealers.find((d) => d.id === state.selectedDealerId) ?? catalogue.dealers[0];
  const daySlots = selectedDealer.slots[state.selectedDay] ?? [];
  const selectedSlot =
    state.selectedSlot && daySlots.includes(state.selectedSlot)
      ? state.selectedSlot
      : null;

  const hasLowSeat = cfg.selectedAccessoryIds.some((id) => id.includes("low"));
  const shortRider = riderHeightAtOrBelow55(rider.riderHeight);
  const showLowSeatPrep =
    (hasLowSeat || shortRider) &&
    cfg.bike.min_seat_height_mm < cfg.bike.std_seat_height_mm;
  const dynamicPrep = showLowSeatPrep
    ? `Fit ${cfg.bike.min_seat_height_mm}mm Low Ride Seat (SKU 1990376) on the ${cfg.selectedVariant.name} test unit; set rear preload for ${formatPillionLabel(rider.pillion)} check.`
    : `Stage ${cfg.bike.name} (${cfg.selectedVariant.name}) with ${rider.city} on-road quote (${formatInr(cfg.breakdown.totalOnRoadInr)}); verify pillion grab-rail & accessory fit list before the slot.`;

  return {
    city: rider.city,
    bikeId: cfg.bike.id,
    bikeName: cfg.bike.name,
    variantName: cfg.selectedVariant.name,
    imageUrl: cfg.selectedVariant.image_url,
    dealers: catalogue.dealers,
    selectedDealerId: selectedDealer.id,
    selectedDay: state.selectedDay,
    selectedSlot,
    prepSummary: dynamicPrep,
    confirmed: Boolean(selectedSlot),
    status: selectedSlot ? "ready" : "awaiting_slot",
  };
}

export function buildHandoffBriefProps(
  catalogue: Catalogue,
  rider: RiderContext,
  state: GarageSessionState
): HandoffBriefProps {
  const cfg = buildConfigProps(catalogue, rider, state);
  const finance = computeEmiBreakdown({
    onRoadInr: cfg.breakdown.totalOnRoadInr,
    downPaymentInr: state.downPaymentInr ?? undefined,
    downPaymentPercent:
      state.downPaymentInr == null ? state.downPaymentPct * 100 : undefined,
    tenureMonths: state.tenureMonths,
    aprPercent: catalogue.financeRules.defaultInterestRateApr,
    maxDownPaymentPct: catalogue.financeRules.maxDownPaymentPct,
  });
  const dealer =
    catalogue.dealers.find((d) => d.id === state.selectedDealerId) ?? catalogue.dealers[0];
  const daySlots = dealer.slots[state.selectedDay] ?? [];
  const slot =
    state.selectedSlot && daySlots.includes(state.selectedSlot)
      ? state.selectedSlot
      : daySlots[0] ?? "10:00 AM";

  const selectedAccessories = cfg.compatibleAccessories.filter((a) =>
    cfg.selectedAccessoryIds.includes(a.id)
  );
  const hasLowSeat = selectedAccessories.some((a) => a.id.includes("low"));

  const shortRider = riderHeightAtOrBelow55(rider.riderHeight);
  const showLowSeatPrep =
    (hasLowSeat || shortRider) &&
    cfg.bike.min_seat_height_mm < cfg.bike.std_seat_height_mm;
  const checklist: string[] = [
    showLowSeatPrep
      ? `Fit ${cfg.bike.min_seat_height_mm}mm Low Ride Seat (SKU 1990376) before rider arrival for ${rider.riderHeight} standover reach.`
      : `Prepare ${cfg.bike.name} (${cfg.selectedVariant.name}) test unit with ${rider.city} on-road quote sheet.`,
    `Stage ${cfg.bike.name} (${cfg.selectedVariant.name}) with ${rider.city} on-road quote sheet (${formatInr(cfg.breakdown.totalOnRoadInr)}).`,
    `Trip & ergonomics brief: ${rider.destination} (${rider.travelMonth}), ${rider.riderHeight} rider, ${rider.pillion} pillion — check rear suspension preload & two-up grab rail.`,
  ];

  if (selectedAccessories.length > 0) {
    checklist.push(
      `Keep Genuine Motorcycle Accessories & fitment estimate ready: ${selectedAccessories.map((a) => `${a.name} (${a.sku})`).join(", ")}.`
    );
  }

  const bookingReference =
    state.bookingReference ||
    `RE-MUM-${dealer.id.replace("dealer-", "").toUpperCase()}-${state.selectedDay.slice(0, 3).toUpperCase()}`;

  return {
    bookingReference,
    city: rider.city,
    rider,
    dealer,
    day: state.selectedDay,
    slot,
    bikeName: cfg.bike.name,
    variantName: cfg.selectedVariant.name,
    variantHex: cfg.selectedVariant.hex,
    imageUrl: cfg.selectedVariant.image_url,
    accessories: selectedAccessories,
    breakdown: cfg.breakdown,
    financeSummary: {
      downPaymentInr: finance.downPaymentInr,
      tenureMonths: finance.tenureMonths,
      monthlyEmiInr: finance.monthlyEmiInr,
      aprPct: catalogue.financeRules.defaultInterestRateApr,
    },
    dealerPrepChecklist: checklist,
  };
}
