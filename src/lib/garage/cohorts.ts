import { z } from "zod";
import {
  createColdRiderContext,
  createNeutralInitialSessionState,
} from "@/lib/catalogue/builders";
import type {
  AgentResponse,
  Catalogue,
  GarageSessionState,
  RiderContext,
} from "@/lib/schemas/garage";

export const UserCohortIdSchema = z.enum([
  "new_visitor",
  "returning_no_consent",
  "returning_cookie_consent",
  "signed_in_dpdp",
]);

export type UserCohortId = z.infer<typeof UserCohortIdSchema>;

export const CohortPrivacyPolicySchema = z.object({
  cohort: UserCohortIdSchema.default("new_visitor"),
  trackingAllowed: z.boolean().default(false),
  storageAllowed: z.boolean().default(true),
  personalizationLevel: z.enum(["none", "session_cookie", "full_dpdp"]).default("none"),
  dpdpConsentActive: z.boolean().default(false),
});

export type CohortPrivacyPolicy = z.infer<typeof CohortPrivacyPolicySchema>;

export interface CohortQuickAction {
  label: string;
  targetComponent: "ConfigCard" | "CalculatorCard" | "BookingCard";
  bikeId?: string;
  variantId?: string;
  accessoryIds?: string[];
  dealerId?: string;
  mirrorPrompt: string;
}

export interface CohortPreset {
  id: UserCohortId;
  label: string;
  shortLabel: string;
  badgeText: string;
  badgeTone: "neutral" | "amber" | "emerald" | "gold";
  noticeText: string | null;
  privacyPolicy: CohortPrivacyPolicy;
  rider: RiderContext;
  state: GarageSessionState;
  arrivalResponse: AgentResponse;
  quickActions: CohortQuickAction[];
  activeSignals: string[];
}

export const COHORT_OPTIONS: Array<{ id: UserCohortId; label: string }> = [
  { id: "new_visitor", label: "1. New Visitor" },
  { id: "returning_no_consent", label: "2. Returning · No Cookies" },
  { id: "returning_cookie_consent", label: "3. Returning · Cookie Consent" },
  { id: "signed_in_dpdp", label: "4. Signed-In · DPDP/GDPR" },
];

export function buildStandardColdArrival(): AgentResponse {
  return {
    assistantMessage:
      "Welcome to The Garage. Tell me how you plan to ride—whether it's mountain passes, coastal highways, or daily Mumbai traffic—or name a budget or model to get started.",
    component: null,
    props: {
      stageKind: "discovery",
      step: 1,
      title: "Built For How You Ride",
      subtitle: "Mumbai Showroom · Tell me your route, budget, or model",
      promptLabel: "Pick a starting point below, or type anything in the bar:",
    },
    suggestedActions: [
      "Suggest a bike under ₹3 lakh in Mumbai",
      "Mountain touring (Spiti / Ladakh)",
      "Coastal ride in Goa, 5'8\", solo",
      "View Mumbai Lineup",
    ],
  };
}

export function getCohortPreset(
  cohortId: UserCohortId,
  catalogue: Catalogue,
  dpdpConsentActive = true
): CohortPreset {
  const coldRider = createColdRiderContext(catalogue);
  const neutralState = createNeutralInitialSessionState(catalogue, 1);

  if (cohortId === "returning_no_consent") {
    return {
      id: cohortId,
      label: "Returning, Unsigned (No Cookie Consent)",
      shortLabel: "Returning · No Cookies",
      badgeText: "Cookies Declined · Stateless Mode",
      badgeTone: "amber",
      noticeText: "Personalization off — browsing without tracking or cookies.",
      privacyPolicy: {
        cohort: cohortId,
        trackingAllowed: false,
        storageAllowed: false,
        personalizationLevel: "none",
        dpdpConsentActive: false,
      },
      rider: coldRider,
      state: neutralState,
      arrivalResponse: buildStandardColdArrival(),
      quickActions: [],
      activeSignals: ["None (cookies declined; sessionStorage & server memory blocked)"],
    };
  }

  if (cohortId === "returning_cookie_consent") {
    const rider: RiderContext = {
      ...coldRider,
      city: "Mumbai",
      style: "roadster",
      destination: "Weekend rides",
    };
    const state: GarageSessionState = {
      ...neutralState,
      selectedBikeId: "classic-350",
      selectedVariantId: "stealth-black",
      selectedAccessoryIds: [],
      bikeLockedByUser: false,
      variantLockedByUser: false,
    };
    return {
      id: cohortId,
      label: "Returning, Unsigned (With Cookie Consent)",
      shortLabel: "Returning · Cookie Consent",
      badgeText: "Cookie Personalization · Session Only",
      badgeTone: "emerald",
      noticeText:
        "Light session cues active (Mumbai · Weekend Rides · last viewed Classic 350). No personal identity stored.",
      privacyPolicy: {
        cohort: cohortId,
        trackingAllowed: true,
        storageAllowed: true,
        personalizationLevel: "session_cookie",
        dpdpConsentActive: false,
      },
      rider,
      state,
      arrivalResponse: {
        ...buildStandardColdArrival(),
        assistantMessage:
          "Welcome back to The Garage. Based on your recent Mumbai weekend-ride browsing, Classic 350 is ready to resume—or tell me what else you'd like to explore.",
        props: {
          stageKind: "discovery",
          step: 1,
          title: "Welcome Back to Mumbai Showroom",
          subtitle: "Session Cookie Cues · Mumbai · Weekend Rides (No PII)",
          promptLabel: "Pick up where you left off or explore another route:",
        },
      },
      quickActions: [
        {
          label: "Welcome back — continue exploring Classic 350",
          targetComponent: "ConfigCard",
          bikeId: "classic-350",
          variantId: "stealth-black",
          accessoryIds: [],
          mirrorPrompt: "Configure Classic 350 in Stealth Black",
        },
      ],
      activeSignals: [
        "City: Mumbai (session cookie)",
        "Recent Terrain: Weekend rides",
        "Last Viewed Model: Classic 350 (Stealth Black)",
        "PII: None",
      ],
    };
  }

  if (cohortId === "signed_in_dpdp") {
    if (!dpdpConsentActive) {
      return {
        id: cohortId,
        label: "Signed-In User (DPDP/GDPR Consent Revoked)",
        shortLabel: "Signed-In · DPDP Paused",
        badgeText: "Aryan S. · Signed In · DPDP Paused",
        badgeTone: "amber",
        noticeText:
          "DPDP/GDPR personalization paused — profile & saved build hidden. Browsing in standard mode.",
        privacyPolicy: {
          cohort: cohortId,
          trackingAllowed: false,
          storageAllowed: false,
          personalizationLevel: "none",
          dpdpConsentActive: false,
        },
        rider: coldRider,
        state: neutralState,
        arrivalResponse: buildStandardColdArrival(),
        quickActions: [],
        activeSignals: ["Signed-in session only · Personalization consent revoked by user"],
      };
    }

    const savedAccessories = [
      "touring-screen",
      "black-adventure-panniers",
      "black-adventure-pannier-rails",
    ].filter((id) => catalogue.accessories.some((accessory) => accessory.id === id));

    const rider: RiderContext = {
      riderName: "Aryan S.",
      city: "Mumbai",
      style: "adventure",
      budgetOnRoadInr: 450000,
      destination: "Highway touring",
      travelMonth: "Flexible",
      riderHeight: "5'10\"",
      pillion: "occasional",
    };
    const state: GarageSessionState = {
      ...neutralState,
      selectedBikeId: "himalayan-450",
      selectedVariantId: "hanle-black",
      selectedAccessoryIds: savedAccessories,
      selectedDealerId: "dealer-b",
      selectedDay: "Saturday",
      selectedSlot: null,
      bikeLockedByUser: false,
      variantLockedByUser: false,
    };

    return {
      id: cohortId,
      label: "Signed-In User (DPDP / GDPR Active)",
      shortLabel: "Signed-In · DPDP/GDPR",
      badgeText: "Aryan S. · Signed In · DPDP/GDPR Active",
      badgeTone: "gold",
      noticeText:
        "Full Garage profile loaded under DPDP/GDPR consent — 5'10\" · Mumbai · Highway Touring · Himalayan 450 (Hanle Black) + saved GMA items.",
      privacyPolicy: {
        cohort: cohortId,
        trackingAllowed: true,
        storageAllowed: true,
        personalizationLevel: "full_dpdp",
        dpdpConsentActive: true,
      },
      rider,
      state,
      arrivalResponse: {
        assistantMessage:
          "Welcome back, Aryan. Your Mumbai highway-touring Himalayan 450 (Hanle Black) with Adventure Touring Screen and Panniers is staged—jump straight into your build, EMI plan, or Bandra test ride.",
        component: null,
        props: {
          stageKind: "discovery",
          step: 1,
          title: "Aryan's Personal Garage",
          subtitle: "Signed In · DPDP/GDPR Consented · Mumbai · 5'10\" · Highway Touring",
          promptLabel: "Resume your saved Garage build or start something new:",
        },
        suggestedActions: [
          "Show EMI for my Himalayan 450 build",
          "Book Saturday test ride at Bandra",
          "Compare Himalayan 450 with Bear 650",
          "View Mumbai Lineup",
        ],
      },
      quickActions: [
        {
          label: "Resume Himalayan 450 Build",
          targetComponent: "ConfigCard",
          bikeId: "himalayan-450",
          variantId: "hanle-black",
          accessoryIds: savedAccessories,
          dealerId: "dealer-b",
          mirrorPrompt: "Configure Himalayan 450 in Hanle Black with touring accessories",
        },
        {
          label: "Check Saved EMI",
          targetComponent: "CalculatorCard",
          bikeId: "himalayan-450",
          variantId: "hanle-black",
          accessoryIds: savedAccessories,
          dealerId: "dealer-b",
          mirrorPrompt: "What would the monthly EMI be for 36 months?",
        },
        {
          label: "Book Bandra Test Ride",
          targetComponent: "BookingCard",
          bikeId: "himalayan-450",
          variantId: "hanle-black",
          accessoryIds: savedAccessories,
          dealerId: "dealer-b",
          mirrorPrompt: "Book a test ride this Saturday in Bandra",
        },
      ],
      activeSignals: [
        "Authenticated Rider: Aryan S. (DPDP/GDPR consent granted)",
        "Rider Profile: 5'10\", Occasional Pillion, ₹4.5L cap, Highway Touring",
        `Saved Build: Himalayan 450 (Hanle Black) + ${savedAccessories.length} GMA Accessories`,
        "Preferred Showroom: Dealer B – Bandra",
      ],
    };
  }

  return {
    id: "new_visitor",
    label: "New Visitor (Default)",
    shortLabel: "New Visitor",
    badgeText: "Cohort: New Visitor",
    badgeTone: "neutral",
    noticeText: null,
    privacyPolicy: {
      cohort: "new_visitor",
      trackingAllowed: false,
      storageAllowed: true,
      personalizationLevel: "none",
      dpdpConsentActive: false,
    },
    rider: coldRider,
    state: neutralState,
    arrivalResponse: buildStandardColdArrival(),
    quickActions: [],
    activeSignals: ["None (fresh visitor session)"],
  };
}
