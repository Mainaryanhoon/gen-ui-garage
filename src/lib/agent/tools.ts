import { FunctionTool, State } from "@google/adk";
import { z } from "zod";
import {
  buildBookingProps,
  buildCalculatorProps,
  buildComparisonProps,
  buildConfigProps,
  rankBikesForRider,
  buildHandoffBriefProps,
  computeEmi,
  computeOnRoadBreakdown,
} from "@/lib/catalogue/builders";
import {
  buildAccessorySelectionForBike,
  matchVariantForColorQuery,
} from "@/lib/garage/smartRecommendations";
import {
  Catalogue,
  ComponentName,
  GarageSessionState,
  RiderContext,
} from "@/lib/schemas/garage";

function readState<T>(state: State | Record<string, unknown> | undefined, key: string, fallback: T): T {
  if (!state) return fallback;
  if (typeof (state as State).get === "function") {
    const val = (state as State).get<T>(key);
    return val !== undefined ? val : fallback;
  }
  const rec = state as Record<string, unknown>;
  return rec[key] !== undefined ? (rec[key] as T) : fallback;
}

function writeState(state: State | Record<string, unknown> | undefined, key: string, value: unknown): void {
  if (!state) return;
  if (typeof (state as State).set === "function") {
    (state as State).set(key, value);
    return;
  }
  (state as Record<string, unknown>)[key] = value;
}

export function createGarageTools(catalogue: Catalogue) {
  const filterBikesTool = new FunctionTool({
    name: "filter_bikes_by_intent",
    description:
      "Evaluates and ranks all 5 Royal Enfield bikes in the Mumbai catalogue against rider on-road budget, route/terrain, height/seat-reach, and pillion preference, and sets activeComponent='ComparisonCard'.",
    parameters: z.object({
      budgetOnRoadInr: z.number().optional().describe("Mumbai on-road budget cap in INR"),
      destinationOrTerrain: z.string().optional().describe("Trip destination or terrain, e.g. Spiti Valley, Ladakh, Goa/Konkan, daily Mumbai commute"),
      travelMonth: z.string().optional().describe("Travel month if mentioned"),
      style: z.string().optional().describe("Riding style: adventure, scrambler, roadster, heritage"),
      riderHeight: z.string().optional().describe("Rider height, e.g. 5'3\" or 5'8\""),
      pillion: z.enum(["solo", "occasional", "frequent"]).optional().describe("Pillion habit"),
    }),
    execute: (args, toolContext) => {
      const st = toolContext?.state;
      if (typeof args.budgetOnRoadInr === "number" && args.budgetOnRoadInr > 0) {
        writeState(st, "budgetOnRoadInr", args.budgetOnRoadInr);
      }
      if (args.destinationOrTerrain) writeState(st, "destination", args.destinationOrTerrain);
      if (args.travelMonth) writeState(st, "travelMonth", args.travelMonth);
      if (args.style) writeState(st, "style", args.style);
      if (args.riderHeight) writeState(st, "riderHeight", args.riderHeight);
      if (args.pillion) writeState(st, "pillion", args.pillion);
      writeState(st, "activeComponent", "ComparisonCard");

      const cap = Number(readState(st, "budgetOnRoadInr", 450000));
      const riderForRank: RiderContext = {
        riderName: String(readState(st, "riderName", "Rider")),
        city: catalogue.city,
        style: String(readState(st, "style", "open")),
        budgetOnRoadInr: cap,
        destination: String(readState(st, "destination", "Mumbai & Beyond")),
        travelMonth: String(readState(st, "travelMonth", "Flexible")),
        riderHeight: String(readState(st, "riderHeight", "Standard")),
        pillion: (readState(st, "pillion", "solo") as RiderContext["pillion"]) || "solo",
      };
      const ranking = rankBikesForRider(catalogue, riderForRank);
      writeState(st, "rankedBikeIds", ranking.rankedBikeIds);
      writeState(st, "recommendedBikeId", ranking.recommendedBikeId);
      const recommendedBike = catalogue.bikes.find((b) => b.id === ranking.recommendedBikeId);
      writeState(st, "recommendedBikeName", recommendedBike?.name ?? ranking.recommendedBikeId);

      const ranked = ranking.rankedBikeIds.map((bikeId, index) => {
        const bike = catalogue.bikes.find((b) => b.id === bikeId);
        if (!bike) return null;
        const minVar = [...bike.variants].sort((a, b) => a.ex_showroom_inr - b.ex_showroom_inr)[0];
        const onRoad = computeOnRoadBreakdown(catalogue, minVar.ex_showroom_inr, 0, catalogue.city);
        return {
          rank: index + 1,
          bikeId: bike.id,
          name: bike.name,
          recommended: index === 0,
          category: bike.category,
          startingExShowroomInr: minVar.ex_showroom_inr,
          startingOnRoadMumbaiInr: onRoad.totalOnRoadInr,
          withinBudget: onRoad.totalOnRoadInr <= cap,
          budgetDeltaInr: cap - onRoad.totalOnRoadInr,
          stdSeatHeightMm: bike.std_seat_height_mm,
          minSeatHeightMm: bike.min_seat_height_mm,
          groundClearanceMm: bike.ground_clearance_mm,
          kerbWeightKg: bike.kerb_weight_kg,
          fuelTankL: bike.fuel_tank_l,
          pillionComfortRating: bike.pillion_comfort_rating,
          terrainTags: bike.terrain_tags,
        };
      }).filter(Boolean);

      return {
        city: catalogue.city,
        budgetCapOnRoadInr: cap,
        rankedBikeIds: ranking.rankedBikeIds,
        recommendedBikeId: ranking.recommendedBikeId,
        recommendedBikeName: recommendedBike?.name ?? ranking.recommendedBikeId,
        leadWith: `Lead your reply with ${recommendedBike?.name} as TOP FIT. Do not recommend a different #1.`,
        bikes: ranked,
      };
    },
  });

  const configureMiyTool = new FunctionTool({
    name: "configure_miy_build",
    description:
      "Selects or updates the active motorcycle, matches colourway (including colour words like 'black', 'stealth black', 'hanle black', 'white', 'red', 'blue', 'green', 'brown', 'grey'), selects compatible GMA accessories, computes Mumbai on-road price & budget variance, and sets activeComponent='ConfigCard'.",
    parameters: z.object({
      bikeId: z
        .enum(["himalayan-450", "scram-440", "guerrilla-450", "bear-650", "classic-350"])
        .optional()
        .describe("Target bike ID; omit to keep the currently selected bike"),
      colorQueryOrVariantId: z
        .string()
        .optional()
        .describe("Colour name or variant ID (e.g. 'black', 'hanle black', 'stealth black', 'kaza-brown')"),
      accessoryIdsToSet: z
        .array(z.string())
        .optional()
        .describe("Explicit compatible accessory IDs to set"),
      addAccessoryIds: z.array(z.string()).optional().describe("Accessory IDs to add"),
      removeAccessoryIds: z.array(z.string()).optional().describe("Accessory IDs to remove"),
      autoRecommendAccessories: z.boolean().optional(),
    }),
    execute: (args, toolContext) => {
      const st = toolContext?.state;
      const prevBikeId = String(readState(st, "selectedBikeId", "himalayan-450"));
      const targetBikeId = args.bikeId ?? prevBikeId;
      const bike = catalogue.bikes.find((b) => b.id === targetBikeId) ?? catalogue.bikes[0];

      const currentVarId =
        prevBikeId === bike.id
          ? String(readState(st, "selectedVariantId", bike.variants[0].id))
          : bike.variants[0].id;

      const { variant } = args.colorQueryOrVariantId
        ? matchVariantForColorQuery(bike, args.colorQueryOrVariantId, currentVarId)
        : { variant: bike.variants.find((v) => v.id === currentVarId) ?? bike.variants[0] };

      const compatibleAccs = catalogue.accessories.filter((a) =>
        a.compatible_bike_ids.includes(bike.id)
      );

      let finalAccIds: string[];
      if (args.accessoryIdsToSet) {
        finalAccIds = args.accessoryIdsToSet.filter((id) =>
          compatibleAccs.some((c) => c.id === id)
        );
      } else if (args.autoRecommendAccessories || prevBikeId !== bike.id) {
        const rec = buildAccessorySelectionForBike({
          bike,
          accessories: catalogue.accessories,
          destination: String(readState(st, "destination", "")),
          travelMonth: String(readState(st, "travelMonth", "")),
          riderHeight: String(readState(st, "riderHeight", "")),
          pillion: String(readState(st, "pillion", "solo")),
        });
        finalAccIds = rec.smartSelectedIds;
      } else {
        const existing = readState<string[]>(st, "selectedAccessoryIds", []);
        finalAccIds = existing.filter((id) => compatibleAccs.some((c) => c.id === id));
      }

      if (args.addAccessoryIds?.length) {
        for (const id of args.addAccessoryIds) {
          if (compatibleAccs.some((c) => c.id === id) && !finalAccIds.includes(id)) {
            finalAccIds.push(id);
          }
        }
      }
      if (args.removeAccessoryIds?.length) {
        finalAccIds = finalAccIds.filter((id) => !args.removeAccessoryIds!.includes(id));
      }

      writeState(st, "selectedBikeId", bike.id);
      writeState(st, "selectedVariantId", variant.id);
      writeState(st, "selectedAccessoryIds", finalAccIds);
      writeState(st, "activeComponent", "ConfigCard");

      const accTotal = compatibleAccs
        .filter((a) => finalAccIds.includes(a.id))
        .reduce((sum, a) => sum + a.price_inr, 0);
      const breakdown = computeOnRoadBreakdown(catalogue, variant.ex_showroom_inr, accTotal, catalogue.city);
      const budget = Number(readState(st, "budgetOnRoadInr", 450000));

      return {
        bikeId: bike.id,
        bikeName: bike.name,
        selectedVariant: { id: variant.id, name: variant.name, exShowroomInr: variant.ex_showroom_inr },
        compatibleAccessories: compatibleAccs.map((a) => ({
          id: a.id,
          sku: a.sku,
          name: a.name,
          priceInr: a.price_inr,
          selected: finalAccIds.includes(a.id),
        })),
        breakdown,
        budgetOnRoadInr: budget,
        withinBudget: breakdown.totalOnRoadInr <= budget,
        budgetVarianceInr: budget - breakdown.totalOnRoadInr,
      };
    },
  });

  const calculateEmiTool = new FunctionTool({
    name: "calculate_emi_plan",
    description:
      "Deterministically calculates monthly EMI, down payment, loan principal, total interest, and total payable from the configured Mumbai on-road price, and sets activeComponent='CalculatorCard'.",
    parameters: z.object({
      downPaymentPct: z.number().min(0.1).max(0.6).optional().describe("Down payment fraction 0.10 to 0.60"),
      downPaymentInr: z.number().optional().describe("Down payment amount in INR"),
      tenureMonths: z.number().optional().describe("Loan tenure in months: 12, 24, 36, 48, or 60"),
    }),
    execute: (args, toolContext) => {
      const st = toolContext?.state;
      const bikeId = String(readState(st, "selectedBikeId", "himalayan-450"));
      const bike = catalogue.bikes.find((b) => b.id === bikeId) ?? catalogue.bikes[0];
      const variantId = String(readState(st, "selectedVariantId", bike.variants[0].id));
      const variant = bike.variants.find((v) => v.id === variantId) ?? bike.variants[0];
      const accIds = readState<string[]>(st, "selectedAccessoryIds", []);
      const accTotal = catalogue.accessories
        .filter((a) => a.compatible_bike_ids.includes(bike.id) && accIds.includes(a.id))
        .reduce((sum, a) => sum + a.price_inr, 0);
      const breakdown = computeOnRoadBreakdown(catalogue, variant.ex_showroom_inr, accTotal, catalogue.city);

      let dpPct = Number(readState(st, "downPaymentPct", catalogue.financeRules.defaultDownPaymentPct));
      if (typeof args.downPaymentPct === "number") {
        dpPct = Math.min(Math.max(args.downPaymentPct, 0.1), 0.6);
      } else if (typeof args.downPaymentInr === "number" && breakdown.totalOnRoadInr > 0) {
        dpPct = Math.min(0.6, Math.max(0.1, args.downPaymentInr / breakdown.totalOnRoadInr));
      }

      const tenure =
        typeof args.tenureMonths === "number" &&
        catalogue.financeRules.allowedTenuresMonths.includes(args.tenureMonths)
          ? args.tenureMonths
          : Number(readState(st, "tenureMonths", catalogue.financeRules.defaultTenureMonths));

      writeState(st, "downPaymentPct", dpPct);
      writeState(st, "tenureMonths", tenure);
      writeState(st, "activeComponent", "CalculatorCard");

      const emi = computeEmi(
        breakdown.totalOnRoadInr,
        dpPct,
        tenure,
        catalogue.financeRules.defaultInterestRateApr
      );

      return {
        bikeId: bike.id,
        bikeName: bike.name,
        variantName: variant.name,
        breakdown,
        aprPct: catalogue.financeRules.defaultInterestRateApr,
        ...emi,
      };
    },
  });

  const listDealerSlotsTool = new FunctionTool({
    name: "list_dealer_slots",
    description:
      "Lists Mumbai Royal Enfield showrooms (Andheri, Bandra, Lower Parel, Powai) and their Saturday/Sunday test-ride slots, optionally selecting a dealer/day/slot or confirming the booking for HandoffBrief.",
    parameters: z.object({
      dealerQueryOrId: z.string().optional().describe("Dealer ID or Mumbai area like Andheri, Bandra, Lower Parel, Powai"),
      day: z.enum(["Saturday", "Sunday"]).optional().describe("Preferred weekend day"),
      slot: z.string().optional().describe("Preferred time slot"),
      confirmBooking: z.boolean().optional().describe("Set true ONLY when user confirms booking or asks for the dealer brief"),
    }),
    execute: (args, toolContext) => {
      const st = toolContext?.state;
      if (args.dealerQueryOrId) {
        const q = args.dealerQueryOrId.toLowerCase();
        const found = catalogue.dealers.find(
          (d) =>
            d.id.toLowerCase() === q ||
            d.name.toLowerCase().includes(q) ||
            (d.area && d.area.toLowerCase().includes(q))
        );
        if (found) writeState(st, "selectedDealerId", found.id);
      }
      if (args.day) writeState(st, "selectedDay", args.day);

      const selectedDealerId = readState<string | null>(st, "selectedDealerId", null);
      const dealer =
        catalogue.dealers.find((d) => d.id === selectedDealerId) ?? catalogue.dealers[0];
      const day = readState<"Saturday" | "Sunday">(st, "selectedDay", "Saturday");
      const slots = dealer.slots[day] ?? [];

      const currentSlot = readState<string | null>(st, "selectedSlot", null);
      if (args.slot && slots.includes(args.slot)) {
        writeState(st, "selectedSlot", args.slot);
      } else if (!currentSlot || !slots.includes(currentSlot)) {
        writeState(st, "selectedSlot", slots[0] ?? "10:00 AM");
      }

      if (args.confirmBooking) {
        const code = dealer.id.split("-")[1]?.toUpperCase() ?? "A";
        writeState(st, "bookingReference", `RE-MUM-${code}-${day.slice(0, 3).toUpperCase()}`);
        writeState(st, "activeComponent", "HandoffBrief");
      } else {
        writeState(st, "activeComponent", "BookingCard");
      }

      return {
        city: catalogue.city,
        dealers: catalogue.dealers,
        selectedDealer: dealer,
        selectedDay: day,
        selectedSlot: readState(st, "selectedSlot", slots[0] ?? "10:00 AM"),
        bookingReference: readState(st, "bookingReference", null),
        activeComponent: readState(st, "activeComponent", "BookingCard"),
      };
    },
  });

  return [filterBikesTool, configureMiyTool, calculateEmiTool, listDealerSlotsTool];
}

export function hydrateSurfaceFromState(
  component: ComponentName | null,
  catalogue: Catalogue,
  rider: RiderContext,
  state: GarageSessionState
): Record<string, unknown> {
  if (!component) return {};
  switch (component) {
    case "ComparisonCard":
      return buildComparisonProps(catalogue, rider) as unknown as Record<string, unknown>;
    case "ConfigCard":
      return buildConfigProps(catalogue, rider, state) as unknown as Record<string, unknown>;
    case "CalculatorCard":
      return buildCalculatorProps(catalogue, rider, state) as unknown as Record<string, unknown>;
    case "BookingCard":
      return buildBookingProps(catalogue, rider, state) as unknown as Record<string, unknown>;
    case "HandoffBrief":
      return buildHandoffBriefProps(catalogue, rider, state) as unknown as Record<string, unknown>;
  }
}
