import { FunctionTool, State } from "@google/adk";
import { z } from "zod";
import {
  buildAllBikeEmiOptions,
  buildBookingProps,
  buildCalculatorProps,
  buildComparisonProps,
  buildConfigProps,
  orderRankedBikeIdsBudgetFirst,
  rankBikesForRider,
  buildHandoffBriefProps,
  computeEmi,
  computeEmiBreakdown,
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
      const pricingCity = String(readState(st, "city", catalogue.city));
      writeState(st, "city", pricingCity);
      const riderForRank: RiderContext = {
        riderName: String(readState(st, "riderName", "Rider")),
        city: pricingCity,
        style: String(readState(st, "style", "open")),
        budgetOnRoadInr: cap,
        destination: String(readState(st, "destination", "Open riding")),
        travelMonth: String(readState(st, "travelMonth", "Flexible")),
        riderHeight: String(readState(st, "riderHeight", "Standard")),
        pillion: (readState(st, "pillion", "solo") as RiderContext["pillion"]) || "solo",
      };
      const ranking = rankBikesForRider(catalogue, riderForRank);
      const rankedBikeIds = orderRankedBikeIdsBudgetFirst(
        catalogue,
        riderForRank,
        ranking.rankedBikeIds
      );
      const recommendedBikeId = ranking.recommendedBikeId;
      writeState(st, "rankedBikeIds", rankedBikeIds);
      writeState(st, "recommendedBikeId", recommendedBikeId);
      const recommendedBike = catalogue.bikes.find((b) => b.id === recommendedBikeId);
      writeState(st, "recommendedBikeName", recommendedBike?.name ?? recommendedBikeId);

      const currentBikeId = String(readState(st, "selectedBikeId", ""));
      const currentLowest = currentBikeId
        ? (() => {
            const b = catalogue.bikes.find((x) => x.id === currentBikeId);
            if (!b) return null;
            const minVar = [...b.variants].sort((a, b) => a.ex_showroom_inr - b.ex_showroom_inr)[0];
            const onRoad = computeOnRoadBreakdown(
              catalogue,
              minVar.ex_showroom_inr,
              0,
              pricingCity
            );
            return { bikeId: currentBikeId, withinBudget: onRoad.totalOnRoadInr <= cap };
          })()
        : null;

      const bikeLocked = Boolean(readState(st, "bikeLockedByUser", false));
      if (
        !bikeLocked &&
        (!currentLowest ||
          !currentLowest.withinBudget ||
          currentBikeId !== recommendedBikeId)
      ) {
        const topModel = catalogue.bikes.find((b) => b.id === recommendedBikeId)!;
        const topVar = [...topModel.variants].sort((a, b) => a.ex_showroom_inr - b.ex_showroom_inr)[0];
        const rec = buildAccessorySelectionForBike({
          bike: topModel,
          accessories: catalogue.accessories,
          destination: riderForRank.destination,
          travelMonth: riderForRank.travelMonth,
          riderHeight: riderForRank.riderHeight,
          pillion: riderForRank.pillion,
        });
        writeState(st, "selectedBikeId", topModel.id);
        writeState(st, "selectedVariantId", topVar.id);
        writeState(st, "selectedAccessoryIds", rec.smartSelectedIds);
      }

      const turnTools = readState<string[]>(st, "turnTools", []);
      writeState(st, "turnTools", [...turnTools, "filter_bikes_by_intent"]);

      const ranked = rankedBikeIds.map((bikeId, index) => {
        const bike = catalogue.bikes.find((b) => b.id === bikeId);
        if (!bike) return null;
        const minVar = [...bike.variants].sort((a, b) => a.ex_showroom_inr - b.ex_showroom_inr)[0];
        const onRoad = computeOnRoadBreakdown(catalogue, minVar.ex_showroom_inr, 0, pricingCity);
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
        city: pricingCity,
        budgetCapOnRoadInr: cap,
        rankedBikeIds,
        recommendedBikeId,
        recommendedBikeName: recommendedBike?.name ?? recommendedBikeId,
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
      const bikeLocked = Boolean(readState(st, "bikeLockedByUser", false));
      const targetBikeId =
        bikeLocked && args.bikeId && args.bikeId !== prevBikeId ? prevBikeId : args.bikeId ?? prevBikeId;
      const bike = catalogue.bikes.find((b) => b.id === targetBikeId) ?? catalogue.bikes[0];

      const currentVarId =
        prevBikeId === bike.id
          ? String(readState(st, "selectedVariantId", bike.variants[0].id))
          : bike.variants[0].id;

      let variant = bike.variants.find((v) => v.id === currentVarId) ?? bike.variants[0];
      if (args.colorQueryOrVariantId) {
        const q = args.colorQueryOrVariantId.toLowerCase();
        if (/\b(different|another|next|other|change)\b/.test(q) && bike.variants.length > 1) {
          const curIdx = bike.variants.findIndex((v) => v.id === variant.id);
          variant = bike.variants[(curIdx + 1) % bike.variants.length];
        } else {
          const matched = matchVariantForColorQuery(
            bike,
            args.colorQueryOrVariantId,
            currentVarId
          ).variant;
          variant =
            bike.variants.find((v) => v.id === matched.id) ?? bike.variants[0];
        }
      }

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
      const turnToolsCfg = readState<string[]>(st, "turnTools", []);
      writeState(st, "turnTools", [...turnToolsCfg, "configure_miy_build"]);

      const accTotal = compatibleAccs
        .filter((a) => finalAccIds.includes(a.id))
        .reduce((sum, a) => sum + a.price_inr, 0);
      const pricingCity = String(readState(st, "city", catalogue.city));
      const breakdown = computeOnRoadBreakdown(catalogue, variant.ex_showroom_inr, accTotal, pricingCity);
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

  const bikeIdEnum = z.enum([
    "himalayan-450",
    "scram-440",
    "guerrilla-450",
    "bear-650",
    "classic-350",
  ]);

  const calculateEmiTool = new FunctionTool({
    name: "calculate_emi_plan",
    description:
      "Calculates exact reducing-balance monthly EMI on Mumbai on-road prices. Supports flexible tenures (6 to 60 months), down payments in INR or %, and returns EMI across all 5 bikes when the rider asks what options they have.",
    parameters: z.object({
      bikeId: bikeIdEnum.optional(),
      downPaymentPct: z.number().min(0.1).max(0.85).optional(),
      downPaymentInr: z.number().min(10000).optional(),
      tenureMonths: z
        .number()
        .int()
        .min(6)
        .max(60)
        .optional()
        .describe("Loan tenure in months (e.g. 6, 12, 24, 36, 48, 60)"),
      compareAllBikes: z
        .boolean()
        .optional()
        .describe("Set true when rider asks what finance options they have for a down payment and tenure"),
    }),
    execute: (args, toolContext) => {
      const st = toolContext?.state;
      const apr = catalogue.financeRules.defaultInterestRateApr;
      const maxDp = catalogue.financeRules.maxDownPaymentPct;

      const tenure =
        typeof args.tenureMonths === "number"
          ? Math.min(60, Math.max(6, Math.round(args.tenureMonths)))
          : Number(readState(st, "tenureMonths", catalogue.financeRules.defaultTenureMonths));

      const lockedEmi = Boolean(readState(st, "bikeLockedByUser", false));
      const sessionBikeId = String(readState(st, "selectedBikeId", catalogue.bikes[0].id));
      const activeBikeId = String(
        lockedEmi ? sessionBikeId : args.bikeId ?? sessionBikeId
      );
      const bike = catalogue.bikes.find((b) => b.id === activeBikeId) ?? catalogue.bikes[0];
      const variantId = String(readState(st, "selectedVariantId", bike.variants[0].id));
      const variant = bike.variants.find((v) => v.id === variantId) ?? bike.variants[0];
      const accIds = readState<string[]>(st, "selectedAccessoryIds", []);
      const accTotal = catalogue.accessories
        .filter((a) => a.compatible_bike_ids.includes(bike.id) && accIds.includes(a.id))
        .reduce((sum, a) => sum + a.price_inr, 0);
      const pricingCity = String(readState(st, "city", catalogue.city));
      const breakdown = computeOnRoadBreakdown(
        catalogue,
        variant.ex_showroom_inr,
        accTotal,
        pricingCity
      );

      let dpPct = Number(readState(st, "downPaymentPct", catalogue.financeRules.defaultDownPaymentPct));
      let dpInr: number | undefined;
      if (typeof args.downPaymentInr === "number") {
        dpInr = args.downPaymentInr;
      } else if (typeof args.downPaymentPct === "number") {
        dpPct = Math.min(maxDp, Math.max(0.1, args.downPaymentPct));
        writeState(st, "downPaymentInr", null);
      }

      writeState(st, "selectedBikeId", bike.id);
      writeState(st, "downPaymentPct", dpPct);
      if (typeof dpInr === "number") {
        writeState(st, "downPaymentInr", dpInr);
      }
      writeState(st, "tenureMonths", tenure);

      const turnToolsEmi = readState<string[]>(st, "turnTools", []);
      writeState(st, "secondaryComponent", null);
      writeState(st, "activeComponent", "CalculatorCard");
      writeState(st, "turnTools", [...turnToolsEmi, "calculate_emi_plan"]);

      const activeEmi =
        typeof dpInr === "number"
          ? computeEmiBreakdown({
              onRoadInr: breakdown.totalOnRoadInr,
              downPaymentInr: dpInr,
              tenureMonths: tenure,
              aprPercent: apr,
              maxDownPaymentPct: maxDp,
            })
          : computeEmi(breakdown.totalOnRoadInr, dpPct, tenure, apr, maxDp);

      const allBikeOptions = buildAllBikeEmiOptions(catalogue, {
        tenureMonths: tenure,
        downPaymentInr: args.downPaymentInr,
        downPaymentPct: typeof args.downPaymentInr === "number" ? undefined : dpPct,
      });

      return {
        activeBikeName: bike.name,
        bikeId: bike.id,
        bikeName: bike.name,
        variantName: variant.name,
        breakdown,
        onRoadMumbaiInr: breakdown.totalOnRoadInr,
        aprPct: apr,
        aprPercent: apr,
        tenureMonths: tenure,
        downPaymentInr: activeEmi.downPaymentInr,
        monthlyEmiInr: activeEmi.monthlyEmiInr,
        totalInterestInr: activeEmi.totalInterestInr,
        loanPrincipalInr: activeEmi.loanPrincipalInr,
        totalPayableInr: activeEmi.totalPayableInr,
        allBikeOptions,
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
      } else if (currentSlot && !slots.includes(currentSlot)) {
        writeState(st, "selectedSlot", null);
      }

      const turnToolsBook = readState<string[]>(st, "turnTools", []);
      if (args.confirmBooking) {
        const code = dealer.id.split("-")[1]?.toUpperCase() ?? "A";
        writeState(st, "bookingReference", `RE-MUM-${code}-${day.slice(0, 3).toUpperCase()}`);
        writeState(st, "activeComponent", "HandoffBrief");
      } else {
        writeState(st, "secondaryComponent", null);
        writeState(st, "activeComponent", "BookingCard");
      }
      writeState(st, "turnTools", [...turnToolsBook, "list_dealer_slots"]);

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

  const getBikeSpecsTool = new FunctionTool({
    name: "get_bike_specs_and_qa",
    description:
      "Read-only: grounded specs, seat heights, variants, Mumbai on-road starting prices, and compatible accessories for one or all 5 catalogue bikes. Does not change the active UI card.",
    parameters: z.object({
      bikeId: z
        .enum(["himalayan-450", "scram-440", "guerrilla-450", "bear-650", "classic-350"])
        .optional(),
    }),
    execute: (args, toolContext) => {
      const st = toolContext?.state;
      const targets = args.bikeId
        ? catalogue.bikes.filter((b) => b.id === args.bikeId)
        : catalogue.bikes;
      const turnToolsQa = readState<string[]>(st, "turnTools", []);
      writeState(st, "turnTools", [...turnToolsQa, "get_bike_specs_and_qa"]);

      return {
        city: catalogue.city,
        financeAprPct: catalogue.financeRules.defaultInterestRateApr,
        bikes: targets.map((b) => {
          const minVar = [...b.variants].sort((a, b) => a.ex_showroom_inr - b.ex_showroom_inr)[0];
          const pricingCity = String(readState(st, "city", catalogue.city));
          const onRoad = computeOnRoadBreakdown(catalogue, minVar.ex_showroom_inr, 0, pricingCity);
          const accs = catalogue.accessories
            .filter((a) => a.compatible_bike_ids.includes(b.id))
            .map((a) => ({ id: a.id, name: a.name, priceInr: a.price_inr }));
          return {
            id: b.id,
            name: b.name,
            category: b.category,
            stdSeatHeightMm: b.std_seat_height_mm,
            minSeatHeightMm: b.min_seat_height_mm,
            groundClearanceMm: b.ground_clearance_mm,
            kerbWeightKg: b.kerb_weight_kg,
            startingOnRoadMumbaiInr: onRoad.totalOnRoadInr,
            variants: b.variants.map((v) => ({
              id: v.id,
              name: v.name,
              exShowroomInr: v.ex_showroom_inr,
            })),
            compatibleAccessories: accs,
          };
        }),
      };
    },
  });

  return [filterBikesTool, configureMiyTool, calculateEmiTool, listDealerSlotsTool, getBikeSpecsTool];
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
      return buildComparisonProps(catalogue, rider, undefined, state) as unknown as Record<
        string,
        unknown
      >;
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
