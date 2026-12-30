import {
  buildBookingProps,
  buildCalculatorProps,
  buildConfigProps,
  buildHandoffBriefProps,
} from "@/lib/catalogue/builders";
import type { CohortPrivacyPolicy } from "@/lib/garage/cohorts";
import { matchVariantForColorQuery } from "@/lib/garage/smartRecommendations";
import reCatalogueJson from "../../../skins/re/catalogue.json";
import {
  AgentResponse,
  Catalogue,
  ComponentName,
  GarageSessionState,
  RiderContext,
} from "@/lib/schemas/garage";

export const EMI_INTENT_RE =
  /\b(emi|down\s*payment|downpayment|tenure|monthly|loan|finance|installment)\b/i;

/** ₹/lakh amounts tied to finance wording — not bare budget caps ("under 3 lakhs"). */
export function matchesEmiDownLakhIntent(message: string): boolean {
  const financeCtx =
    /(down\s*payment|downpayment|\bdown\b|emi|finance|monthly|tenure|\b\d+\s*months?\b|installment)/i.test(
      message
    );
  const lakhAmt =
    /(\d+(?:\.\d+)?)\s*(?:l|lac|lakh|lakhs)\b/i.test(message) ||
    /(\d+(?:\.\d+)?)lakh/i.test(message);
  return financeCtx && lakhAmt;
}

export const BOOKING_INTENT_RE =
  /\b(book|test\s*ride|slot|dealer|showroom|bandra|andheri|powai|parel)\b/i;

export const EXPLICIT_TIME_RE =
  /\b(?:1[0-2]|0?[1-9])(?::[0-5]\d)?\s*(?:am|pm)\b|\b(?:[01]?\d|2[0-3]):[0-5]\d\b|\b(morning|afternoon|evening|noon)\b/i;

export function userSpecifiedExplicitTime(message: string): boolean {
  return EXPLICIT_TIME_RE.test(message);
}

export function userConfirmedBooking(message: string): boolean {
  const q = message.toLowerCase();
  return (
    /\bconfirm\b/.test(q) ||
    /lock\s*slot/.test(q) ||
    /dealer\s*brief/.test(q) ||
    /handoff/.test(q)
  );
}

export function turnUsedEmiTool(turnTools: string[] | undefined): boolean {
  return (
    turnTools?.includes("calculate_emi_plan") ||
    turnTools?.includes("calculate_emi") ||
    false
  );
}

export function turnUsedBookingTool(turnTools: string[] | undefined): boolean {
  return turnTools?.includes("list_dealer_slots") ?? false;
}

export function shouldForceCalculatorStage(
  message: string,
  turnTools?: string[],
  options?: { action?: string }
): boolean {
  if (options?.action === "stage_transition") return false;
  if (BOOKING_INTENT_RE.test(message) && !EMI_INTENT_RE.test(message) && !turnUsedEmiTool(turnTools)) {
    return false;
  }
  const compareBudgetIntent =
    /\b(under|suggest|recommend|compare|which bike|lineup|good bike)\b/i.test(message) &&
    !/\b(emi|down\s*payment|downpayment|finance|monthly|tenure|installment)\b/i.test(message);
  if (compareBudgetIntent && !turnUsedEmiTool(turnTools) && !matchesEmiDownLakhIntent(message)) {
    return false;
  }
  return (
    turnUsedEmiTool(turnTools) ||
    EMI_INTENT_RE.test(message) ||
    matchesEmiDownLakhIntent(message)
  );
}

export function shouldGuardBookingSlot(
  message: string,
  options?: { action?: string }
): boolean {
  if (options?.action === "stage_transition" && userConfirmedBooking(message)) {
    return false;
  }
  if (userConfirmedBooking(message)) return false;
  return !userSpecifiedExplicitTime(message);
}

export function applyGarageStageGuards(input: {
  message: string;
  action?: string;
  catalogue: Catalogue;
  rider: RiderContext;
  state: GarageSessionState;
  response: AgentResponse;
  turnTools?: string[];
  explicitActionBikeId?: string | null;
  priorLockedBikeId?: string | null;
  priorLockedVariantId?: string | null;
}): { response: AgentResponse; state: GarageSessionState } {
  let { response, state } = input;
  const turnTools = input.turnTools ?? [];

  const resolved = resolveAuthoritativeBikeId({
    userMessage: input.message,
    explicitActionBikeId: input.explicitActionBikeId,
    lockedBikeId:
      input.priorLockedBikeId ??
      (state.bikeLockedByUser ? state.selectedBikeId : null),
    llmBikeId: state.selectedBikeId,
  });
  state = applyResolvedBikeToState(input.catalogue, state, resolved);

  const resolvedVariant = resolveAuthoritativeVariantId({
    catalogue: input.catalogue,
    bikeId: state.selectedBikeId,
    userMessage: input.message,
    switchedBike: resolved.switched,
    lockedVariantId:
      input.priorLockedVariantId ??
      (state.variantLockedByUser ? state.selectedVariantId : null),
    currentVariantId: state.selectedVariantId,
  });
  state = {
    ...state,
    selectedVariantId: resolvedVariant.variantId,
    variantLockedByUser: resolvedVariant.lockedByUser,
  };

  if (shouldForceCalculatorStage(input.message, turnTools, { action: input.action })) {
    const calcProps = buildCalculatorProps(input.catalogue, input.rider, state);
    response = {
      ...response,
      component: "CalculatorCard",
      props: calcProps as unknown as Record<string, unknown>,
      secondaryComponents: undefined,
    };
  }

  const bookingStage =
    response.component === "BookingCard" || response.component === "HandoffBrief";
  const bookingToolRan = turnUsedBookingTool(turnTools);

  if (
    (bookingStage || bookingToolRan) &&
    shouldGuardBookingSlot(input.message, { action: input.action })
  ) {
    state = {
      ...state,
      selectedSlot: null,
      bookingReference: null,
    };

    const bookingProps = buildBookingProps(input.catalogue, input.rider, state);
    const dealer =
      input.catalogue.dealers.find((d) => d.id === bookingProps.selectedDealerId) ??
      input.catalogue.dealers[0];

    response = {
      ...response,
      component: "BookingCard",
      props: {
        ...bookingProps,
        confirmed: false,
        status: "awaiting_slot",
      } as unknown as Record<string, unknown>,
      secondaryComponents: undefined,
      assistantMessage: `Your ${bookingProps.bikeName} (${bookingProps.variantName}) build is staged for ${bookingProps.selectedDay} at ${dealer.name} — pick a time slot below to lock your VIP bay pass.`,
    };
  }

  if (response.component === "ConfigCard") {
    response = {
      ...response,
      props: buildConfigProps(input.catalogue, input.rider, state) as unknown as Record<
        string,
        unknown
      >,
    };
  } else if (response.component === "CalculatorCard") {
    response = {
      ...response,
      props: buildCalculatorProps(input.catalogue, input.rider, state) as unknown as Record<
        string,
        unknown
      >,
    };
  } else if (response.component === "BookingCard" && response.props?.status !== "awaiting_slot") {
    response = {
      ...response,
      props: buildBookingProps(input.catalogue, input.rider, state) as unknown as Record<
        string,
        unknown
      >,
    };
  } else if (response.component === "HandoffBrief") {
    response = {
      ...response,
      props: buildHandoffBriefProps(input.catalogue, input.rider, state) as unknown as Record<
        string,
        unknown
      >,
    };
  }

  return { response, state };
}

const BIKE_MENTION_PATTERNS: Array<{ bikeId: string; re: RegExp }> = [
  { bikeId: "classic-350", re: /\bcla+s+ic(\s*350)?\b|\bclssic(\s*350)?\b/i },
  {
    bikeId: "himalayan-450",
    re: /\bhimala?ya?n(\s*450)?\b|\bhimalaya(\s*450)?\b|\bhimlayan(\s*450)?\b/i,
  },
  {
    bikeId: "guerrilla-450",
    re: /\bg[uo]r+[ei]+l+a+(\s*450)?\b|\bguerr?illa(\s*450)?\b/i,
  },
  { bikeId: "scram-440", re: /\bscra?m(\s*440)?\b|\bscrm(\s*440)?\b/i },
  { bikeId: "bear-650", re: /\bbear(\s*650)?\b/i },
];

export function detectAllExplicitBikeMentions(message: string): string[] {
  const hits: string[] = [];
  for (const { bikeId, re } of BIKE_MENTION_PATTERNS) {
    if (re.test(message)) hits.push(bikeId);
  }
  return hits;
}

export function detectExplicitBikeMention(message: string): string | null {
  return detectAllExplicitBikeMentions(message)[0] ?? null;
}

export function resolveAuthoritativeBikeId(params: {
  userMessage: string;
  explicitActionBikeId?: string | null;
  lockedBikeId?: string | null;
  llmBikeId?: string | null;
}): { bikeId: string | null; switched: boolean; lockedByUser: boolean } {
  const mentions = detectAllExplicitBikeMentions(params.userMessage);
  const singleMention = mentions.length === 1 ? mentions[0] : null;
  const chosen = params.explicitActionBikeId || singleMention;

  if (chosen) {
    const previousBike = params.lockedBikeId ?? params.llmBikeId ?? null;
    return {
      bikeId: chosen,
      switched: Boolean(previousBike && previousBike !== chosen),
      lockedByUser: true,
    };
  }

  if (params.lockedBikeId) {
    return {
      bikeId: params.lockedBikeId,
      switched: false,
      lockedByUser: true,
    };
  }

  return { bikeId: params.llmBikeId ?? null, switched: false, lockedByUser: false };
}

export function applyResolvedBikeToState(
  catalogue: Catalogue,
  state: GarageSessionState,
  resolved: { bikeId: string | null; switched: boolean; lockedByUser: boolean }
): GarageSessionState {
  if (!resolved.bikeId) {
    return { ...state, bikeLockedByUser: resolved.lockedByUser || state.bikeLockedByUser };
  }
  const bike = catalogue.bikes.find((b) => b.id === resolved.bikeId);
  if (!bike) {
    return { ...state, bikeLockedByUser: resolved.lockedByUser || state.bikeLockedByUser };
  }

  const variantStillValid =
    !resolved.switched && bike.variants.some((v) => v.id === state.selectedVariantId);

  const accessories = resolved.switched
    ? []
    : state.selectedAccessoryIds.filter((id) =>
        catalogue.accessories.some(
          (a) => a.id === id && a.compatible_bike_ids.includes(bike.id)
        )
      );

  return {
    ...state,
    selectedBikeId: bike.id,
    selectedVariantId: variantStillValid ? state.selectedVariantId : bike.variants[0].id,
    variantLockedByUser: resolved.switched ? false : Boolean(state.variantLockedByUser),
    selectedAccessoryIds: accessories,
    bikeLockedByUser: resolved.lockedByUser || state.bikeLockedByUser,
  };
}

const VARIANT_KEYWORD_RE =
  /\b(black|stealth|white|red|redditch|halcyon|gunmetal|chrome|emerald|medallion|bronze|sand|slate|blue|green|silver|grey|gray|gold|golden|orange|brown|hanle|kamet|kaza|mana|force|teal|trail|apex|twilight|shadow|ash|peix|smoke|brava|boardwalk|honey|gorkha|commando|madras|signature|gun|dark)\b/i;

export function detectExplicitVariantMention(
  message: string,
  bikeId: string,
  catalogue?: Catalogue
): string | null {
  const cat = catalogue ?? (reCatalogueJson as unknown as Catalogue);
  const bike = cat.bikes.find((b) => b.id === bikeId);
  if (!bike || !message.trim()) return null;

  const q = message.toLowerCase();
  const hasKeyword = VARIANT_KEYWORD_RE.test(q);
  const hasDirectName = bike.variants.some((v) => {
    const vName = v.name.toLowerCase();
    const vId = v.id.toLowerCase().replace(/-/g, " ");
    return q.includes(vName) || (vId.length > 2 && q.includes(vId));
  });

  if (!hasKeyword && !hasDirectName) return null;

  const matched = matchVariantForColorQuery(bike, message);
  return matched.matchedByKeyword ? matched.variant.id : null;
}

export function resolveAuthoritativeVariantId(params: {
  catalogue: Catalogue;
  bikeId: string;
  userMessage: string;
  switchedBike: boolean;
  lockedVariantId?: string | null;
  currentVariantId?: string | null;
}): { variantId: string; lockedByUser: boolean } {
  const bike =
    params.catalogue.bikes.find((b) => b.id === params.bikeId) ??
    params.catalogue.bikes[0];
  const isValid = (id?: string | null): id is string =>
    Boolean(id && bike.variants.some((v) => v.id === id));

  const mentioned = detectExplicitVariantMention(
    params.userMessage,
    bike.id,
    params.catalogue
  );
  if (mentioned && isValid(mentioned)) {
    return { variantId: mentioned, lockedByUser: true };
  }

  if (params.switchedBike) {
    return { variantId: bike.variants[0].id, lockedByUser: false };
  }

  if (isValid(params.lockedVariantId)) {
    return { variantId: params.lockedVariantId, lockedByUser: true };
  }

  if (isValid(params.currentVariantId)) {
    return { variantId: params.currentVariantId, lockedByUser: false };
  }

  return { variantId: bike.variants[0].id, lockedByUser: false };
}

export function snapshotLabelForStage(
  component: ComponentName | null | string,
  bikeName?: string,
  stageKind?: string
): string {
  if (component === "DiscoveryCard" || (component === null && stageKind === "discovery")) {
    return "Arrival";
  }
  if (component === "ComparisonCard" || (component === null && stageKind !== "off_script")) {
    return "Compare Models";
  }
  if (component === "ConfigCard") return bikeName ? `${bikeName} · Config` : "Config";
  if (component === "CalculatorCard") return "EMI Plan";
  if (component === "BookingCard") return "Book the Ride";
  if (component === "HandoffBrief") return "VIP Pass";
  return "Garage";
}

export function formatActiveSessionMemoryBlock(params: {
  firstUserPrompt: string | null;
  state: GarageSessionState;
  rider: RiderContext;
  bikeName?: string;
  variantName?: string;
  turnSummaries?: string[];
  privacyPolicy?: CohortPrivacyPolicy | null;
}): string {
  const policy = params.privacyPolicy;
  if (policy && !policy.storageAllowed && policy.personalizationLevel === "none") {
    const reason =
      policy.cohort === "signed_in_dpdp"
        ? "DPDP/GDPR CONSENT REVOKED — do not reference saved rider profile, personal identity, or past visits."
        : "STATELESS / NO COOKIE CONSENT — do not reference prior visits or store personal preferences.";
    return `[PRIVACY GOVERNANCE: ${reason}]
Active bike for this turn only: ${params.state.selectedBikeId}${params.bikeName ? ` (${params.bikeName})` : ""}
City: ${params.rider.city}`.trim();
  }

  const lock = params.state.bikeLockedByUser
    ? `LOCKED BIKE: ${params.state.selectedBikeId}${params.bikeName ? ` (${params.bikeName})` : ""} — do not pass a different bikeId unless the user names another catalogue motorcycle.`
    : `Selected bike (unlocked): ${params.state.selectedBikeId}`;
  const variantLabel = params.variantName
    ? `${params.variantName} (${params.state.selectedVariantId})`
    : params.state.selectedVariantId;
  const variantLine = params.state.variantLockedByUser
    ? `LOCKED COLOUR / VARIANT: ${variantLabel} — keep this exact colour in your reply and tool calls unless the user picks another colour or switches bikes.`
    : `Variant: ${variantLabel}`;
  const summaries = params.turnSummaries?.length
    ? `Recent stages: ${params.turnSummaries.join(" → ")}`
    : "";
  const governanceHeader =
    policy?.cohort === "returning_cookie_consent"
      ? "[PRIVACY GOVERNANCE: SESSION COOKIE ONLY — light browsing cues (city/terrain/last-viewed model) only; zero PII]"
      : policy?.cohort === "signed_in_dpdp" && policy.dpdpConsentActive
        ? `[PRIVACY GOVERNANCE: SIGNED-IN DPDP/GDPR CONSENT ACTIVE — rider=${params.rider.riderName}, height=${params.rider.riderHeight}, terrain=${params.rider.destination}]`
        : "";

  return `${governanceHeader ? `${governanceHeader}\n` : ""}[ACTIVE SESSION MEMORY]
First ask: ${params.firstUserPrompt ?? "(none yet)"}
${lock}
${variantLine}
Accessories: ${params.state.selectedAccessoryIds.join(", ") || "none"}
City: ${params.rider.city}
EMI: downPaymentInr=${params.state.downPaymentInr ?? "pct"} tenure=${params.state.tenureMonths}m
${summaries}`.trim();
}

export function journeyStepFromComponent(
  component: ComponentName | null,
  stageKind?: string
): 1 | 2 | 3 | 4 {
  if (component === null && stageKind === "discovery") return 1;
  if (component === null || component === "ComparisonCard") return 1;
  if (component === "ConfigCard") return 2;
  if (component === "CalculatorCard") return 3;
  if (component === "BookingCard" || component === "HandoffBrief") return 4;
  return 1;
}