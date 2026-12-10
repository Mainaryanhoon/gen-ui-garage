import fs from "node:fs";
import path from "node:path";
import {
  buildBookingProps,
  buildCalculatorProps,
  buildComparisonProps,
  buildConfigProps,
  buildHandoffBriefProps,
  computeEmi,
  computeOnRoadBreakdown,
  createColdRiderContext,
  createInitialSessionState,
  createNeutralInitialSessionState,
  syncActiveBuildToTopFit,
} from "@/lib/catalogue/builders";
import {
  Catalogue,
  CatalogueSchema,
  ComponentName,
  GarageSessionState,
  RiderContext,
  ThemeConfig,
  ThemeSchema,
} from "@/lib/schemas/garage";

export {
  buildBookingProps,
  buildCalculatorProps,
  buildComparisonProps,
  buildConfigProps,
  buildHandoffBriefProps,
  computeEmi,
  computeOnRoadBreakdown,
  createColdRiderContext,
  createInitialSessionState,
  createNeutralInitialSessionState,
  syncActiveBuildToTopFit,
};

// ─── Startup Validation ────────────────────────────────────────────────────────
// Called once at first getCatalogue() call. Throws loudly at startup so errors
// surface at build / server-start rather than silently corrupting live prices.
function validateCatalogueIntegrity(catalogue: Catalogue, skinId: string): void {
  const errors: string[] = [];

  // Mumbai anchor: pricing city must be Mumbai
  if (catalogue.city !== "Mumbai") {
    errors.push(`catalogue.city must be "Mumbai", got "${catalogue.city}"`);
  }

  // onRoadRules Mumbai anchor
  const rules = catalogue.onRoadRules;
  if (rules.city !== "Mumbai") {
    errors.push(`onRoadRules.city must be "Mumbai", got "${rules.city}"`);
  }
  if (rules.rtoRate !== 0.12) {
    errors.push(`onRoadRules.rtoRate must be 0.12 (Mumbai 12%), got ${rules.rtoRate}`);
  }
  if (rules.insuranceEstimate !== 24500) {
    errors.push(`onRoadRules.insuranceEstimate must be 24500, got ${rules.insuranceEstimate}`);
  }
  if (rules.handlingFee !== 2500) {
    errors.push(`onRoadRules.handlingFee must be 2500, got ${rules.handlingFee}`);
  }

  // cityRulesByCity must include Mumbai entry matching onRoadRules
  const mumbaiCity = catalogue.cityRulesByCity?.["Mumbai"];
  if (!mumbaiCity) {
    errors.push("cityRulesByCity must have a 'Mumbai' entry for future multi-city expansion");
  } else {
    if (mumbaiCity.rtoRate !== rules.rtoRate) {
      errors.push(`cityRulesByCity.Mumbai.rtoRate (${mumbaiCity.rtoRate}) must match onRoadRules.rtoRate (${rules.rtoRate})`);
    }
  }

  // Finance rules anchor: 9.5% APR default
  const finance = catalogue.financeRules;
  if (finance.defaultInterestRateApr !== 9.5) {
    errors.push(`financeRules.defaultInterestRateApr must be 9.5%, got ${finance.defaultInterestRateApr}`);
  }
  if (finance.minDownPaymentPct !== 0.1) {
    errors.push(`financeRules.minDownPaymentPct must be 0.1 (10%), got ${finance.minDownPaymentPct}`);
  }
  if (finance.maxDownPaymentPct !== 0.85) {
    errors.push(`financeRules.maxDownPaymentPct must be 0.85 (85%), got ${finance.maxDownPaymentPct}`);
  }
  if (!finance.allowedTenuresMonths.every((t) => [6, 12, 24, 36, 48, 60].includes(t))) {
    errors.push(
      `financeRules.allowedTenuresMonths must be [6,12,24,36,48,60], got ${JSON.stringify(finance.allowedTenuresMonths)}`
    );
  }

  // Bikes: at least 1, all must have variants with positive prices
  if (catalogue.bikes.length === 0) {
    errors.push("catalogue.bikes must not be empty");
  }
  for (const bike of catalogue.bikes) {
    if (bike.variants.length === 0) {
      errors.push(`bike "${bike.id}" has no variants`);
    }
    for (const v of bike.variants) {
      if (v.ex_showroom_inr <= 0) {
        errors.push(`bike "${bike.id}" variant "${v.id}" has non-positive ex_showroom_inr`);
      }
    }
  }

  // Accessories: compatible_bike_ids must reference known bikes
  const bikeIds = new Set(catalogue.bikes.map((b) => b.id));
  for (const acc of catalogue.accessories) {
    for (const bid of acc.compatible_bike_ids) {
      if (!bikeIds.has(bid)) {
        errors.push(`accessory "${acc.id}" references unknown bike_id "${bid}"`);
      }
    }
    if (acc.functional_tags.length === 0) {
      errors.push(`accessory "${acc.id}" must have at least one functional_tag`);
    }
  }

  // Dealers: must be 4 anonymized Mumbai dealers with Sat+Sun slots
  if (catalogue.dealers.length < 4) {
    errors.push(`must have at least 4 dealers, got ${catalogue.dealers.length}`);
  }
  for (const dealer of catalogue.dealers) {
    if (dealer.city !== "Mumbai") {
      errors.push(`dealer "${dealer.id}" city must be "Mumbai", got "${dealer.city}"`);
    }
    if (dealer.slots.Saturday.length === 0) {
      errors.push(`dealer "${dealer.id}" must have Saturday slots`);
    }
    if (dealer.slots.Sunday.length === 0) {
      errors.push(`dealer "${dealer.id}" must have Sunday slots`);
    }
  }

  // demoPreset: defaultBikeId and accessoryIds must resolve
  const preset = catalogue.demoPreset;
  if (!bikeIds.has(preset.defaultBikeId)) {
    errors.push(`demoPreset.defaultBikeId "${preset.defaultBikeId}" not found in bikes`);
  }
  const defaultBike = catalogue.bikes.find((b) => b.id === preset.defaultBikeId);
  if (defaultBike && !defaultBike.variants.some((v) => v.id === preset.defaultVariantId)) {
    errors.push(`demoPreset.defaultVariantId "${preset.defaultVariantId}" not found on bike "${preset.defaultBikeId}"`);
  }
  const accIds = new Set(catalogue.accessories.map((a) => a.id));
  for (const aid of preset.defaultAccessoryIds) {
    if (!accIds.has(aid)) {
      errors.push(`demoPreset.defaultAccessoryIds references unknown accessory "${aid}"`);
    }
  }

  // Off-script policies: must have at least the 4 canonical topics
  const requiredTopics = ["apparel_helmets", "rentals_tours", "service_rsa", "competitors_ev"];
  const actualTopics = new Set(catalogue.offScriptPolicies.map((p) => p.topic));
  for (const topic of requiredTopics) {
    if (!actualTopics.has(topic)) {
      errors.push(`offScriptPolicies must include topic "${topic}"`);
    }
  }

  if (errors.length > 0) {
    throw new Error(
      `[reCatalogue] Catalogue integrity check FAILED for skin "${skinId}":\n` +
        errors.map((e) => `  • ${e}`).join("\n")
    );
  }
}

const catalogueCache = new Map<string, Catalogue>();
const themeCache = new Map<string, ThemeConfig>();

export function getCatalogue(skinId = "re"): Catalogue {
  if (catalogueCache.has(skinId)) {
    return catalogueCache.get(skinId)!;
  }
  const filePath = path.join(process.cwd(), "skins", skinId, "catalogue.json");
  const raw = JSON.parse(fs.readFileSync(filePath, "utf8"));
  const parsed = CatalogueSchema.parse(raw);
  validateCatalogueIntegrity(parsed, skinId);
  catalogueCache.set(skinId, parsed);
  return parsed;
}

export function getTheme(skinId = "re"): ThemeConfig {
  if (themeCache.has(skinId)) {
    return themeCache.get(skinId)!;
  }
  const filePath = path.join(process.cwd(), "skins", skinId, "theme.json");
  const raw = JSON.parse(fs.readFileSync(filePath, "utf8"));
  const parsed = ThemeSchema.parse(raw);
  themeCache.set(skinId, parsed);
  return parsed;
}

/**
 * Deterministic Hydration: guarantees zero hallucinated prices, specs, dealers, or URLs.
 * Component props are always reconstructed from skins/re/catalogue.json.
 */
export function hydrateComponentProps(
  component: ComponentName | null,
  rawProps: Record<string, unknown>,
  catalogue: Catalogue,
  rider: RiderContext,
  state: GarageSessionState
): Record<string, unknown> {
  if (!component) return {};

  const nextState: GarageSessionState = { ...state };
  if (typeof rawProps.bikeId === "string" && catalogue.bikes.some((b) => b.id === rawProps.bikeId)) {
    nextState.selectedBikeId = rawProps.bikeId;
    const targetBike = catalogue.bikes.find((b) => b.id === rawProps.bikeId)!;
    if (!targetBike.variants.some((v) => v.id === nextState.selectedVariantId)) {
      nextState.selectedVariantId = targetBike.variants[0].id;
    }
  }
  if (typeof rawProps.variantId === "string") {
    const bike = catalogue.bikes.find((b) => b.id === nextState.selectedBikeId);
    if (bike?.variants.some((v) => v.id === rawProps.variantId)) {
      nextState.selectedVariantId = rawProps.variantId;
    }
  }
  if (Array.isArray(rawProps.accessoryIds)) {
    const validIds = rawProps.accessoryIds.filter(
      (id): id is string =>
        typeof id === "string" && catalogue.accessories.some((a) => a.id === id)
    );
    if (validIds.length > 0 || rawProps.accessoryIds.length === 0) {
      nextState.selectedAccessoryIds = validIds;
    }
  }
  if (typeof rawProps.dealerId === "string" && catalogue.dealers.some((d) => d.id === rawProps.dealerId)) {
    nextState.selectedDealerId = rawProps.dealerId;
  }
  if (rawProps.day === "Saturday" || rawProps.day === "Sunday") {
    nextState.selectedDay = rawProps.day;
  }
  if (typeof rawProps.slot === "string") {
    nextState.selectedSlot = rawProps.slot;
  }
  if (typeof rawProps.downPaymentPct === "number") {
    nextState.downPaymentPct = Math.min(
      Math.max(rawProps.downPaymentPct, catalogue.financeRules.minDownPaymentPct),
      catalogue.financeRules.maxDownPaymentPct
    );
  }
  if (
    typeof rawProps.tenureMonths === "number" &&
    catalogue.financeRules.allowedTenuresMonths.includes(rawProps.tenureMonths)
  ) {
    nextState.tenureMonths = rawProps.tenureMonths;
  }

  switch (component) {
    case "ComparisonCard": {
      const filterIds = Array.isArray(rawProps.bikeIds)
        ? rawProps.bikeIds.filter((id): id is string => typeof id === "string")
        : undefined;
      return buildComparisonProps(catalogue, rider, filterIds, nextState) as unknown as Record<
        string,
        unknown
      >;
    }
    case "ConfigCard":
      return buildConfigProps(catalogue, rider, nextState) as unknown as Record<string, unknown>;
    case "CalculatorCard":
      return buildCalculatorProps(catalogue, rider, nextState) as unknown as Record<string, unknown>;
    case "BookingCard":
      return buildBookingProps(catalogue, rider, nextState) as unknown as Record<string, unknown>;
    case "HandoffBrief":
      return buildHandoffBriefProps(catalogue, rider, nextState) as unknown as Record<string, unknown>;
  }
}
