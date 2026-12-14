import { z } from "zod";

/**
 * Day 1 Locked 5-Component Zod Contract.
 * Chosen over @a2ui/react after Day 1 gate evaluation to preserve
 * full-screen Royal Enfield stage fidelity and instant client-side bindings.
 */
export const ComponentNameSchema = z.enum([
  "ComparisonCard",
  "ConfigCard",
  "CalculatorCard",
  "BookingCard",
  "HandoffBrief",
]);

export type ComponentName = z.infer<typeof ComponentNameSchema>;

export const SecondarySurfaceSchema = z.object({
  component: ComponentNameSchema,
  props: z.record(z.string(), z.unknown()),
});

export type SecondarySurface = z.infer<typeof SecondarySurfaceSchema>;

export const AgentResponseSchema = z.object({
  assistantMessage: z.string().min(1),
  component: ComponentNameSchema.nullable(),
  props: z.record(z.string(), z.unknown()),
  suggestedActions: z.array(z.string()).max(4).default([]),
  /** Optional docked workbench cards. Primary `component` stays backward-compatible. */
  secondaryComponents: z.array(SecondarySurfaceSchema).max(2).optional(),
});

export type AgentResponse = z.infer<typeof AgentResponseSchema>;

export const VariantSchema = z.object({
  id: z.string(),
  name: z.string(),
  hex: z.string(),
  ex_showroom_inr: z.number().int().positive(),
  image_url: z.string(),
  source_image_url: z.string().nullable().optional(),
});

export type BikeVariant = z.infer<typeof VariantSchema>;

export const BikeSchema = z.object({
  id: z.string(),
  name: z.string(),
  category: z.string(),
  engine_cc: z.number(),
  power_ps: z.number(),
  torque_nm: z.number(),
  kerb_weight_kg: z.number(),
  ground_clearance_mm: z.number(),
  fuel_tank_l: z.number(),
  std_seat_height_mm: z.number(),
  min_seat_height_mm: z.number(),
  pillion_comfort_rating: z.number(),
  terrain_tags: z.array(z.string()),
  hero_image_url: z.string(),
  source_url: z.string().optional(),
  dealer_prep_note: z.string(),
  variants: z.array(VariantSchema).min(1),
});

export type Bike = z.infer<typeof BikeSchema>;

export const AccessorySchema = z.object({
  id: z.string(),
  sku: z.string(),
  name: z.string(),
  price_inr: z.number().int().positive(),
  compatible_bike_ids: z.array(z.string()),
  functional_tags: z.array(z.string()),
  image_url: z.string().nullable().optional(),
});

export type Accessory = z.infer<typeof AccessorySchema>;

export const DealerSchema = z.object({
  id: z.string(),
  name: z.string(),
  city: z.string(),
  area: z.string().optional(),
  slots: z.object({
    Saturday: z.array(z.string()),
    Sunday: z.array(z.string()),
  }),
});

export type Dealer = z.infer<typeof DealerSchema>;

export const OnRoadRulesSchema = z.object({
  city: z.string(),
  state: z.string().optional(),
  rtoRate: z.number(),
  insuranceEstimate: z.number(),
  handlingFee: z.number(),
});

export const CatalogueSchema = z.object({
  skinId: z.string(),
  city: z.string(),
  currency: z.string(),
  scrapedAt: z.string().optional(),
  sourceUrl: z.string().optional(),
  onRoadRules: OnRoadRulesSchema,
  cityRulesByCity: z.record(z.string(), OnRoadRulesSchema).optional(),
  financeRules: z.object({
    defaultInterestRateApr: z.number(),
    minDownPaymentPct: z.number(),
    maxDownPaymentPct: z.number(),
    defaultDownPaymentPct: z.number().default(0.2),
    defaultTenureMonths: z.number().default(36),
    allowedTenuresMonths: z.array(z.number()),
  }),
  demoPreset: z.object({
    riderName: z.string(),
    city: z.string(),
    style: z.string(),
    budgetOnRoadInr: z.number(),
    destination: z.string(),
    travelMonth: z.string(),
    riderHeight: z.string(),
    pillion: z.string(),
    defaultBikeId: z.string(),
    defaultVariantId: z.string(),
    defaultAccessoryIds: z.array(z.string()),
    calculatedBuildOnRoadInr: z.number(),
  }),
  bikes: z.array(BikeSchema),
  accessories: z.array(AccessorySchema),
  dealers: z.array(DealerSchema),
  offScriptPolicies: z.array(
    z.object({
      topic: z.string(),
      keywords: z.array(z.string()).optional(),
      reply: z.string(),
    })
  ),
});

export type Catalogue = z.infer<typeof CatalogueSchema>;

export const ThemeSchema = z.object({
  skinId: z.string(),
  brandName: z.string(),
  experienceTitle: z.string(),
  badgeText: z.string().optional(),
  cityLabel: z.string(),
  colors: z.object({
    bgPrimary: z.string(),
    bgSurface: z.string(),
    bgElevated: z.string(),
    borderSubtle: z.string(),
    borderStrong: z.string(),
    accentPrimary: z.string(),
    accentSecondary: z.string(),
    textPrimary: z.string(),
    textMuted: z.string(),
    statusEligible: z.string(),
    statusWarning: z.string(),
  }),
  typography: z.object({
    displayClass: z.string(),
    bodyClass: z.string(),
  }),
  copy: z.object({
    composerPlaceholder: z.string(),
    emptyPromptHint: z.string(),
    bookCta: z.string(),
    configureCta: z.string(),
    financeCta: z.string(),
    compareCta: z.string(),
  }),
});

export type ThemeConfig = z.infer<typeof ThemeSchema>;

export const RiderContextSchema = z.object({
  riderName: z.string().default("Rider"),
  city: z.string().default("Mumbai"),
  style: z.string().default("open"),
  budgetOnRoadInr: z.number().default(450000),
  destination: z.string().default("Open riding"),
  travelMonth: z.string().default("Flexible"),
  riderHeight: z.string().default("Standard"),
  pillion: z.string().default("solo"),
});

export type RiderContext = z.infer<typeof RiderContextSchema>;

export const GarageSessionStateSchema = z.object({
  selectedBikeId: z.string(),
  selectedVariantId: z.string(),
  selectedAccessoryIds: z.array(z.string()),
  downPaymentPct: z.number(),
  /** When set, EMI uses this exact INR down payment (not recomputed from %) */
  downPaymentInr: z.number().nullable().optional().default(null),
  tenureMonths: z.number(),
  selectedDealerId: z.string().nullable().default(null),
  selectedDay: z.enum(["Saturday", "Sunday"]).default("Saturday"),
  selectedSlot: z.string().nullable().default(null),
  bookingReference: z.string().nullable().default(null),
  discoveryStep: z.number().int().min(0).max(4).default(0),
  /** Filled by filter_bikes_by_intent / deterministic compare — drives TOP FIT badge order */
  rankedBikeIds: z.array(z.string()).optional(),
  recommendedBikeId: z.string().optional(),
  /** Once the rider names or clicks a bike, later LLM turns cannot silently revert it. */
  bikeLockedByUser: z.boolean().optional().default(false),
  /** Once the rider names or clicks a colour/variant, later turns cannot silently revert it. */
  variantLockedByUser: z.boolean().optional().default(false),
  firstUserPrompt: z.string().nullable().optional().default(null),
});

export type GarageSessionState = z.infer<typeof GarageSessionStateSchema>;

export interface OnRoadBreakdown {
  city: string;
  exShowroomInr: number;
  rtoInr: number;
  insuranceInr: number;
  handlingInr: number;
  accessoriesInr: number;
  totalOnRoadInr: number;
}

export interface ComparisonBikeItem {
  bikeId: string;
  name: string;
  category: string;
  heroImageUrl: string;
  startingExShowroomInr: number;
  startingOnRoadInr: number;
  withinBudget: boolean;
  budgetDeltaInr: number;
  engineCc: number;
  powerPs: number;
  torqueNm: number;
  kerbWeightKg: number;
  groundClearanceMm: number;
  fuelTankL: number;
  stdSeatHeightMm: number;
  minSeatHeightMm: number;
  pillionComfortRating: number;
  fitNotes: string[];
  recommended: boolean;
}

export interface ComparisonCardProps {
  title: string;
  subtitle: string;
  city: string;
  budgetOnRoadInr: number;
  items: ComparisonBikeItem[];
}

export interface ConfigCardProps {
  bike: Bike;
  selectedVariant: BikeVariant;
  compatibleAccessories: Accessory[];
  selectedAccessoryIds: string[];
  breakdown: OnRoadBreakdown;
  budgetOnRoadInr: number;
  withinBudget: boolean;
  ergonomicsNote: string;
}

export interface CalculatorCardProps {
  bikeId: string;
  bikeName: string;
  variantName: string;
  imageUrl: string;
  breakdown: OnRoadBreakdown;
  aprPct: number;
  minDownPaymentPct: number;
  maxDownPaymentPct: number;
  downPaymentPct: number;
  downPaymentInr: number;
  loanPrincipalInr: number;
  tenureMonths: number;
  allowedTenuresMonths: number[];
  monthlyEmiInr: number;
  totalInterestInr: number;
  totalPayableInr: number;
}

export interface BookingCardProps {
  city: string;
  bikeId: string;
  bikeName: string;
  variantName: string;
  imageUrl: string;
  dealers: Dealer[];
  selectedDealerId: string;
  selectedDay: "Saturday" | "Sunday";
  selectedSlot: string | null;
  prepSummary: string;
  confirmed?: boolean;
  status?: "awaiting_slot" | "ready";
}

export interface HandoffBriefProps {
  bookingReference: string;
  city: string;
  rider: RiderContext;
  dealer: Dealer;
  day: "Saturday" | "Sunday";
  slot: string;
  bikeName: string;
  variantName: string;
  variantHex: string;
  imageUrl: string;
  accessories: Accessory[];
  breakdown: OnRoadBreakdown;
  financeSummary: {
    downPaymentInr: number;
    tenureMonths: number;
    monthlyEmiInr: number;
    aprPct: number;
  };
  dealerPrepChecklist: string[];
}
