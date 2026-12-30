import { isFinalResponse, stringifyContent } from "@google/adk";
import {
  ADK_APP_NAME,
  ensureAdkSession,
  getOrCreateGarageRunner,
  hasLiveModelCredentials,
} from "@/lib/agent/sessionStore";
import { isCompetitorCompareQuery } from "@/lib/agent/competitorAgent";
import { hydrateSurfaceFromState } from "@/lib/agent/tools";
import {
  buildBookingProps,
  buildCalculatorProps,
  buildComparisonProps,
  buildConfigProps,
  buildHandoffBriefProps,
  createNeutralInitialSessionState,
  getCatalogue,
  syncActiveBuildToTopFit,
} from "@/lib/catalogue/reCatalogue";
import {
  buildAllBikeEmiOptions,
  formatInr,
} from "@/lib/catalogue/builders";
import { parseCityFromText } from "@/lib/catalogue/cityPricing";
import {
  buildAccessorySelectionForBike,
  matchVariantForColorQuery,
} from "@/lib/garage/smartRecommendations";
import {
  applyGarageStageGuards,
  applyResolvedBikeToState,
  BOOKING_INTENT_RE,
  detectAllExplicitBikeMentions,
  detectExplicitBikeMention,
  detectExplicitVariantMention,
  formatActiveSessionMemoryBlock,
  resolveAuthoritativeBikeId,
  resolveAuthoritativeVariantId,
  shouldForceCalculatorStage,
} from "@/lib/garage/stageGuards";
import type { CohortPrivacyPolicy } from "@/lib/garage/cohorts";
import type { ClientMemoryPayload } from "@/lib/garage/clientMemory";
import {
  clearServerSessionMemory,
  overlayClientMemoryOnState,
  readServerSessionMemory,
  writeServerSessionMemory,
} from "@/lib/garage/serverSessionMemory";
import {
  AgentResponse,
  Catalogue,
  ComponentName,
  ComponentNameSchema,
  GarageSessionState,
  RiderContext,
} from "@/lib/schemas/garage";

export interface GarageTurnInput {
  sessionId: string;
  message: string;
  action?: "cold_arrival" | "arrival" | "prompt" | "stage_transition" | "reset";
  targetComponent?: ComponentName;
  rider: RiderContext;
  state: GarageSessionState;
  skinId?: string;
  clientMemory?: ClientMemoryPayload | null;
  privacyPolicy?: CohortPrivacyPolicy | null;
}

export interface GarageTurnOutput {
  response: AgentResponse;
  nextState: GarageSessionState;
  nextRider: RiderContext;
  engine: "google-adk-vertex" | "google-adk-gemini" | "grounded-deterministic";
  activeAgent: string;
}

function competitorOffScriptResponse(catalogue: Catalogue): AgentResponse {
  const policy = catalogue.offScriptPolicies.find((p) => p.topic === "competitors_ev");
  return {
    assistantMessage:
      policy?.reply ??
      "This showroom covers Royal Enfield motorcycles in the Mumbai catalogue. I can compare the Himalayan 450, Scram 440, Guerrilla 450, Bear 650, or Classic 350 with Mumbai on-road pricing.",
    component: null,
    props: { stageKind: "off_script" },
    suggestedActions: ["View Mumbai Lineup", "Build Himalayan 450", "Estimate EMI"],
  };
}

function honestOffersMessage(city: string): AgentResponse {
  return {
    assistantMessage: `I don't have live dealership offers, exchange bonuses, or festival schemes connected here yet—your selected ${city} dealer will confirm any active promotions during your test ride. In the meantime, I can adjust your build, EMI plan, or book your test ride.`,
    component: null,
    props: { stageKind: "off_script" },
    suggestedActions: ["Estimate EMI", "Book Mumbai Test Ride", "View Mumbai Lineup"],
  };
}

function checkOffScript(message: string, catalogue: Catalogue): AgentResponse | null {
  const lower = message.toLowerCase();

  if (/offer|discount|deal|promo|scheme|exchange|cashback|festival/i.test(lower)) {
    const city = parseCityFromText(message) ?? catalogue.city;
    return honestOffersMessage(city);
  }

  for (const policy of catalogue.offScriptPolicies) {
    if (policy.topic === "competitors_ev" && isCompetitorCompareQuery(message)) continue;
    if (policy.keywords?.some((kw) => lower.includes(kw))) {
      return {
        assistantMessage: policy.reply,
        component: null,
        props: { stageKind: "off_script" },
        suggestedActions: [
          "View Mumbai Lineup",
          "Build Himalayan 450",
          "Estimate EMI",
        ],
      };
    }
  }

  const nonCatalogueModels = [
    "interceptor",
    "continental gt",
    "super meteor",
    "shotgun",
    "hunter",
    "meteor 350",
    "bullet 350",
    "bullet 650",
    "himalayan 750",
    "himalayan 440",
    "scram 411",
    "goan classic",
    "ninja",
    "duke",
    "himalayan 650",
    "xpulse",
    "dominar",
    "speed 400",
  ];
  const matchedUnknown = nonCatalogueModels.find((m) => lower.includes(m));
  if (matchedUnknown) {
    return {
      assistantMessage: `That model (${matchedUnknown}) isn't part of our Mumbai showroom lineup here. I can walk you through the Himalayan 450, Scram 440, Guerrilla 450, Bear 650, or Classic 350 with Mumbai on-road pricing.`,
      component: null,
      props: { stageKind: "off_script" },
      suggestedActions: [
        "View Mumbai Lineup",
        "Build Himalayan 450",
        "Build Classic 350",
      ],
    };
  }

  return null;
}

function compactComparisonCopy(
  rider: RiderContext,
  topName: string,
  secondName?: string
): string {
  const reach =
    rider.riderHeight && rider.riderHeight !== "Standard"
      ? `${rider.riderHeight} reach for `
      : "";
  const terrain =
    rider.destination &&
    rider.destination !== "Open riding" &&
    rider.destination !== "Mumbai & Beyond"
      ? rider.destination
      : `${rider.city} riding`;
  const second = secondName ? ` ${secondName} is next if you want an alternative.` : "";
  return `${topName} is TOP FIT for ${reach}${terrain} under ₹${rider.budgetOnRoadInr.toLocaleString("en-IN")} on-road in Mumbai.${second}`;
}

function isShowroomMatchmakingQuery(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes("which bike") ||
    lower.includes("suggest") ||
    lower.includes("recommend") ||
    lower.includes("suits me") ||
    lower.includes("what will you suggest") ||
    lower.includes("daily") ||
    lower.includes("day basis") ||
    lower.includes("weekend") ||
    lower.includes("under") ||
    /height\s*\d/.test(lower)
  );
}

function buildColdWelcomeResponse(): AgentResponse {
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

function parseRiderUpdatesFromText(
  text: string,
  currentRider: RiderContext
): { nextRider: RiderContext; detectedFields: string[] } {
  const lower = text.toLowerCase();
  const nextRider: RiderContext = { ...currentRider };
  const detectedFields: string[] = [];

  if (
    lower.includes("adventure") ||
    lower.includes("mountain") ||
    lower.includes("high-altitude") ||
    lower.includes("spiti") ||
    lower.includes("ladakh") ||
    lower.includes("leh")
  ) {
    nextRider.style = "adventure";
    detectedFields.push("style");
  } else if (lower.includes("scrambler") || lower.includes("trail")) {
    nextRider.style = "scrambler";
    detectedFields.push("style");
  } else if (
    lower.includes("daily") ||
    lower.includes("day basis") ||
    lower.includes("everyday") ||
    lower.includes("every day") ||
    lower.includes("commute")
  ) {
    nextRider.style = "commute";
    detectedFields.push("style");
  } else if (lower.includes("weekend") || lower.includes("roadster") || lower.includes("highway") || lower.includes("coastal") || lower.includes("goa")) {
    nextRider.style = "roadster";
    detectedFields.push("style");
  } else if (lower.includes("heritage") || lower.includes("classic") || lower.includes("relaxed")) {
    nextRider.style = "heritage";
    detectedFields.push("style");
  }

  if (lower.includes("spiti")) {
    nextRider.destination = "Spiti Valley";
    detectedFields.push("destination");
  } else if (lower.includes("ladakh") || lower.includes("leh")) {
    nextRider.destination = "Ladakh";
    detectedFields.push("destination");
  } else if (lower.includes("konkan") || lower.includes("goa")) {
    nextRider.destination = "Konkan Coast";
    detectedFields.push("destination");
  } else if (
    lower.includes("day basis") ||
    lower.includes("daily") ||
    lower.includes("commute") ||
    lower.includes("everyday")
  ) {
    nextRider.destination = `${nextRider.city} daily commute`;
    detectedFields.push("destination");
  } else if (lower.includes("weekend")) {
    nextRider.destination = "Weekend rides";
    detectedFields.push("destination");
  } else if (
    lower.includes("western ghat") ||
    lower.includes("lonavala") ||
    (lower.includes("ghat") && !lower.includes("under"))
  ) {
    nextRider.destination = "Mumbai & Western Ghats";
    detectedFields.push("destination");
  }

  const months = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
  ];
  for (const m of months) {
    if (lower.includes(m.toLowerCase())) {
      nextRider.travelMonth = m;
      detectedFields.push("month");
      break;
    }
  }

  const heightByLabel = text.match(/height\s*(\d)\s*[^\d]{0,4}(\d{1,2})/i);
  const heightFeetWord = text.match(/(\d)\s*(?:ft|feet|foot)(?:\s*(\d{1,2}))?/i);
  const heightPrime = text.match(/(\d)\s*'\s*(\d{1,2})/);
  if (heightByLabel) {
    nextRider.riderHeight = `${heightByLabel[1]}'${heightByLabel[2]}"`;
    detectedFields.push("height");
  } else if (heightFeetWord) {
    nextRider.riderHeight = `${heightFeetWord[1]}'${heightFeetWord[2] ?? "0"}"`;
    detectedFields.push("height");
  } else if (heightPrime) {
    nextRider.riderHeight = `${heightPrime[1]}'${heightPrime[2]}"`;
    detectedFields.push("height");
  } else if (lower.includes("short rider") || lower.includes("5'3") || /\b5\s+3\b/.test(lower)) {
    nextRider.riderHeight = "5'3\"";
    detectedFields.push("height");
  }

  if (/\bpriya\b/i.test(text)) {
    nextRider.riderName = "Priya";
  }

  if (lower.includes("occasional pillion") || lower.includes("sometimes pillion")) {
    nextRider.pillion = "occasional";
    detectedFields.push("pillion");
  } else if (lower.includes("frequent pillion") || lower.includes("two-up") || lower.includes("with pillion")) {
    nextRider.pillion = "frequent";
    detectedFields.push("pillion");
  } else if (lower.includes("solo")) {
    nextRider.pillion = "solo";
    detectedFields.push("pillion");
  }

  if (lower.includes("show all")) {
    nextRider.budgetOnRoadInr = 550000;
    detectedFields.push("budget");
  } else {
    const lakhMatch = lower.match(/(\d+(?:\.\d+)?)\s*(?:l|lac|lakh|lakhs)\b/);
    if (lakhMatch) {
      nextRider.budgetOnRoadInr = Math.round(Number.parseFloat(lakhMatch[1]) * 100000);
      detectedFields.push("budget");
    } else {
      const inrMatch = text.match(/(?:₹|rs\.?|under|budget)?\s*([\d,]{5,7})/i);
      if (inrMatch) {
        const parsed = Number.parseInt(inrMatch[1].replace(/,/g, ""), 10);
        if (Number.isFinite(parsed) && parsed >= 100000) {
          nextRider.budgetOnRoadInr = parsed;
          detectedFields.push("budget");
        }
      }
    }
  }

  const cityHit = parseCityFromText(text);
  if (cityHit) {
    nextRider.city = cityHit;
    detectedFields.push("city");
  }

  return { nextRider, detectedFields };
}

function isStatelessPrivacyMode(policy?: CohortPrivacyPolicy | null): boolean {
  return Boolean(
    policy && !policy.storageAllowed && policy.personalizationLevel === "none"
  );
}

function isExplicitSingleBikeSelectionPrompt(message: string): boolean {
  const mentions = detectAllExplicitBikeMentions(message);
  if (mentions.length !== 1) return false;
  if (/\b(compare|versus|vs)\b/i.test(message)) return false;
  if (/\b(under\s*\d|suggest a bike|which bike)\b/i.test(message)) return false;
  return true;
}

function runDeterministicTurn(
  input: GarageTurnInput,
  catalogue: Catalogue
): GarageTurnOutput {
  if (input.action === "cold_arrival") {
    return {
      nextState: { ...input.state, discoveryStep: 1 },
      nextRider: input.rider,
      response: buildColdWelcomeResponse(),
      engine: "grounded-deterministic",
      activeAgent: "garage_root_orchestrator",
    };
  }

  if (input.action === "arrival") {
    const nextState = { ...input.state, discoveryStep: 0 };
    const compProps = buildComparisonProps(catalogue, input.rider);
    const him = compProps.items.find((i) => i.bikeId === "himalayan-450");
    return {
      nextState,
      nextRider: input.rider,
      engine: "grounded-deterministic",
      activeAgent: "matchmaking_advisor_agent",
      response: {
        assistantMessage: `Welcome, ${input.rider.riderName}. For ${input.rider.destination} in ${input.rider.travelMonth} under your ${input.rider.city} on-road budget of ₹${input.rider.budgetOnRoadInr.toLocaleString("en-IN")}, the Himalayan 450 leads with 230mm clearance and an 805mm Low Ride Seat option${him ? ` (starting ₹${him.startingOnRoadInr.toLocaleString("en-IN")} on-road)` : ""}.`,
        component: "ComparisonCard",
        props: compProps as unknown as Record<string, unknown>,
        suggestedActions: [
          "Build Himalayan 450",
          "Compare with Scram 440",
          "Estimate EMI",
          "Book Mumbai Test Ride",
        ],
      },
    };
  }

  const nextState: GarageSessionState = { ...input.state, discoveryStep: 0 };
  const lower = input.message.toLowerCase().trim();
  const { nextRider, detectedFields } = parseRiderUpdatesFromText(input.message, input.rider);

  // Check explicit bike mention, including common typos.
  let bikeSwitched = false;
  const mentionedBikeId = detectExplicitBikeMention(input.message);
  const singleBikeSelection = isExplicitSingleBikeSelectionPrompt(input.message);
  if (mentionedBikeId) {
    const bike = catalogue.bikes.find((candidate) => candidate.id === mentionedBikeId);
    if (bike) {
      const switched = nextState.selectedBikeId !== bike.id;
      nextState.selectedBikeId = bike.id;
      nextState.bikeLockedByUser = true;
      if (switched) {
        nextState.selectedVariantId = bike.variants[0].id;
        nextState.variantLockedByUser = false;
        const rec = buildAccessorySelectionForBike({
          bike,
          accessories: catalogue.accessories,
          destination: nextRider.destination,
          travelMonth: nextRider.travelMonth,
          riderHeight: nextRider.riderHeight,
          pillion: nextRider.pillion,
        });
        nextState.selectedAccessoryIds = rec.smartSelectedIds;
        bikeSwitched = true;
      } else if (singleBikeSelection && nextState.selectedAccessoryIds.length === 0) {
        const rec = buildAccessorySelectionForBike({
          bike,
          accessories: catalogue.accessories,
          destination: nextRider.destination,
          travelMonth: nextRider.travelMonth,
          riderHeight: nextRider.riderHeight,
          pillion: nextRider.pillion,
        });
        nextState.selectedAccessoryIds = rec.smartSelectedIds;
      }
    }
  }

  // Universal colour matching on active bike
  const activeBike = catalogue.bikes.find((b) => b.id === nextState.selectedBikeId) ?? catalogue.bikes[0];
  const colorMatch = matchVariantForColorQuery(activeBike, input.message, nextState.selectedVariantId);
  if (colorMatch.matchedByKeyword) {
    nextState.selectedVariantId = colorMatch.variant.id;
    nextState.variantLockedByUser = true;
  }

  // Accessory toggles
  const isRemove = lower.includes("remove") || lower.includes("without") || lower.includes("drop");
  const toggleAcc = (id: string) => {
    if (!catalogue.accessories.some((a) => a.id === id && a.compatible_bike_ids.includes(activeBike.id))) return;
    if (isRemove) {
      nextState.selectedAccessoryIds = nextState.selectedAccessoryIds.filter((x) => x !== id);
    } else if (!nextState.selectedAccessoryIds.includes(id)) {
      nextState.selectedAccessoryIds = [...nextState.selectedAccessoryIds, id];
    }
  };
  if (lower.includes("low seat") || lower.includes("805")) toggleAcc("low-ride-seat");
  if (lower.includes("pannier") && !lower.includes("soft")) {
    toggleAcc("black-adventure-panniers");
    toggleAcc("black-adventure-pannier-rails");
  }
  if (lower.includes("soft pannier") || lower.includes("rackless")) toggleAcc("rally-rackless-soft-panniers");
  if (lower.includes("screen") || lower.includes("windshield")) toggleAcc("touring-screen");
  if (lower.includes("hand guard") || lower.includes("handguard")) toggleAcc("black-rally-hand-guards");
  if (lower.includes("engine guard")) toggleAcc("black-large-engine-guards");

  // Dealer & slot mentions
  for (const d of catalogue.dealers) {
    if (
      lower.includes(d.name.toLowerCase()) ||
      (d.area && lower.includes(d.area.toLowerCase().split(" ")[0])) ||
      lower.includes(d.id)
    ) {
      nextState.selectedDealerId = d.id;
    }
  }
  if (lower.includes("sunday") || /\bsun\b/.test(lower)) nextState.selectedDay = "Sunday";
  if (lower.includes("saturday") || /\bsat\b/.test(lower)) {
    nextState.selectedDay = "Saturday";
  }

  const explicitSlot = parseExplicitBookingSlot(lower);
  if (explicitSlot) {
    nextState.selectedSlot = explicitSlot;
  } else if (
    (lower.includes("book") ||
      lower.includes("test ride") ||
      lower.includes("slot") ||
      lower.includes("dealer")) &&
    !lower.includes("confirm")
  ) {
    nextState.selectedSlot = null;
  }

  const tenureMatch = lower.match(/\b(6|12|24|36|48|60)\s*(?:m|mo|months?)\b/);
  if (tenureMatch) nextState.tenureMonths = Number.parseInt(tenureMatch[1], 10);
  if (/\bmax of 6\b|\bjust 6\s*months?\b|\bonly 6\s*months?\b/.test(lower)) {
    nextState.tenureMonths = 6;
  }
  const dpMatch = lower.match(/\b(10|15|20|25|30|35|40|45|50|55|60|70|75|80|85)\s*%/);
  if (dpMatch) {
    nextState.downPaymentPct = Math.min(
      catalogue.financeRules.maxDownPaymentPct,
      Number.parseInt(dpMatch[1], 10) / 100
    );
    nextState.downPaymentInr = null;
  }

  let component: ComponentName | undefined = input.targetComponent;
  const configIntent =
    bikeSwitched ||
    singleBikeSelection ||
    colorMatch.matchedByKeyword ||
    lower.includes("configure") ||
    lower.includes("build") ||
    lower.includes("colour") ||
    lower.includes("color") ||
    lower.includes("accessory") ||
    lower.includes("accessories") ||
    lower.includes("seat") ||
    lower.includes("pannier") ||
    lower.includes("screen");
  const emiIntent =
    lower.includes("emi") ||
    lower.includes("finance") ||
    lower.includes("loan") ||
    lower.includes("monthly") ||
    lower.includes("down payment") ||
    lower.includes("tenure") ||
    /\b(6|12|24|36|48|60)\s*m\b/.test(lower);
  const bookIntent =
    lower.includes("book") ||
    lower.includes("test ride") ||
    lower.includes("slot") ||
    lower.includes("saturday") ||
    lower.includes("sunday") ||
    lower.includes("dealer") ||
    lower.includes("andheri") ||
    lower.includes("bandra") ||
    lower.includes("lower parel") ||
    lower.includes("powai");

  if (
    emiIntent ||
    /(down\s*payment|downpayment|\bdown\b)/.test(lower)
  ) {
    const lakhDp =
      lower.match(/(\d+(?:\.\d+)?)\s*(?:l|lac|lakh|lakhs)\b/) ??
      lower.match(/(\d+(?:\.\d+)?)lakh/);
    if (lakhDp) {
      nextState.downPaymentInr = Math.round(Number.parseFloat(lakhDp[1]) * 100000);
    }
  }

  if (!component) {
    if (
      lower.includes("confirm") ||
      lower.includes("brief") ||
      lower.includes("handoff") ||
      lower.includes("lock slot")
    ) {
      component = "HandoffBrief";
    } else if (bookIntent) {
      component = "BookingCard";
    } else if (emiIntent) {
      component = "CalculatorCard";
    } else if (configIntent) {
      component = "ConfigCard";
    } else if (
      lower.includes("compare") ||
      lower.includes("suggest") ||
      lower.includes("recommend") ||
      lower.includes("lineup") ||
      lower.includes("eligible") ||
      lower.includes("which bike") ||
      detectedFields.length > 0
    ) {
      component = "ComparisonCard";
    }
  }

  if (!component) {
    return {
      nextState,
      nextRider,
      engine: "grounded-deterministic",
      activeAgent: "garage_root_orchestrator",
      response: {
        assistantMessage: `I can compare Mumbai on-road options for ${nextRider.destination}, configure any of our 5 models with Genuine Motorcycle Accessories, calculate monthly EMI, or book a weekend test ride. What would you like to look at?`,
        component: null,
        props: { stageKind: "off_script" },
        suggestedActions: [
          "View Mumbai Lineup",
          `Build ${activeBike.name}`,
          "Estimate EMI",
          "Book Mumbai Test Ride",
        ],
      },
    };
  }

  switch (component) {
    case "ComparisonCard": {
      const syncedState = syncActiveBuildToTopFit(catalogue, nextRider, nextState);
      const props = buildComparisonProps(catalogue, nextRider, undefined, syncedState);
      const top = props.items[0];
      const second = props.items[1];
      return {
        nextState: syncedState,
        nextRider,
        engine: "grounded-deterministic",
        activeAgent: "matchmaking_advisor_agent",
        response: {
          assistantMessage: compactComparisonCopy(nextRider, top?.name ?? "this lineup", second?.name),
          component: "ComparisonCard",
          props: props as unknown as Record<string, unknown>,
          suggestedActions: [
            `Build ${props.items[0]?.name ?? activeBike.name}`,
            "Estimate EMI",
            "Book Mumbai Test Ride",
          ],
        },
      };
    }
    case "ConfigCard": {
      const props = buildConfigProps(catalogue, nextRider, nextState);
      return {
        nextState,
        nextRider,
        engine: "grounded-deterministic",
        activeAgent: "miy_build_stylist_agent",
        response: {
          assistantMessage: `${props.bike.name} in ${props.selectedVariant.name} comes to ₹${props.breakdown.totalOnRoadInr.toLocaleString("en-IN")} on-road in ${nextRider.city} with ${props.selectedAccessoryIds.length} accessories.`,
          component: "ConfigCard",
          props: props as unknown as Record<string, unknown>,
          suggestedActions: ["Estimate EMI", "Book Mumbai Test Ride", "View Mumbai Lineup"],
        },
      };
    }
    case "CalculatorCard": {
      const props = buildCalculatorProps(catalogue, nextRider, nextState);
      const wantsLineup =
        /(what options|options do i have|which bike|lineup)/.test(lower) ||
        (/(down\s*payment|downpayment|\bdown\b)/.test(lower) &&
          /(6|six)\s*months?/.test(lower));
      let assistantMessage = `On your ₹${props.breakdown.totalOnRoadInr.toLocaleString("en-IN")} ${props.bikeName} (${props.variantName}) ${nextRider.city} build, ${Math.round(props.downPaymentPct * 100)}% down brings EMI to ₹${props.monthlyEmiInr.toLocaleString("en-IN")}/month over ${props.tenureMonths} months.`;
      if (wantsLineup) {
        const lakhDp =
      lower.match(/(\d+(?:\.\d+)?)\s*(?:l|lac|lakh|lakhs)\b/) ??
      lower.match(/(\d+(?:\.\d+)?)lakh/);
        const dpInr = lakhDp
          ? Math.round(Number.parseFloat(lakhDp[1]) * 100000)
          : props.downPaymentInr;
        const rows = buildAllBikeEmiOptions(catalogue, {
          tenureMonths: props.tenureMonths,
          downPaymentInr: dpInr,
        });
        const summary = rows
          .map((r) => `${r.bikeName} ₹${r.monthlyEmiInr.toLocaleString("en-IN")}/mo`)
          .join("; ");
        assistantMessage = `With ${formatInr(dpInr)} down over ${props.tenureMonths} months at ${props.aprPct}% APR in ${nextRider.city}: ${summary}. Calculator shows your active ${props.bikeName} build.`;
      }
      return {
        nextState,
        nextRider,
        engine: "grounded-deterministic",
        activeAgent: "emi_finance_advisor_agent",
        response: {
          assistantMessage,
          component: "CalculatorCard",
          props: props as unknown as Record<string, unknown>,
          suggestedActions: ["Book Mumbai Test Ride", `Back to ${props.bikeName} build`, "View dealer brief"],
        },
      };
    }
    case "BookingCard": {
      const props = buildBookingProps(catalogue, nextRider, nextState);
      const dealer = props.dealers.find((d) => d.id === props.selectedDealerId) ?? props.dealers[0];
      const slotHint = props.selectedSlot
        ? `${props.selectedDay} · ${props.selectedSlot} locked.`
        : `Choose a time on ${props.selectedDay} at ${dealer.name} — your build & EMI stay intact.`;
      return {
        nextState,
        nextRider,
        engine: "grounded-deterministic",
        activeAgent: "showroom_concierge_agent",
        response: {
          assistantMessage: `Pick a ${nextRider.city} showroom for your ${props.bikeName} (${props.variantName}) test ride. ${slotHint}`,
          component: "BookingCard",
          props: props as unknown as Record<string, unknown>,
          suggestedActions: ["Confirm dealer brief", "Estimate EMI", `Adjust ${props.bikeName} build`],
        },
      };
    }
    case "HandoffBrief": {
      const props = buildHandoffBriefProps(catalogue, nextRider, nextState);
      nextState.bookingReference = props.bookingReference;
      return {
        nextState,
        nextRider,
        engine: "grounded-deterministic",
        activeAgent: "showroom_concierge_agent",
        response: {
          assistantMessage: `Your ${nextRider.city} showroom brief (${props.bookingReference}) is ready for ${props.dealer.name} on ${props.day} at ${props.slot}.`,
          component: "HandoffBrief",
          props: props as unknown as Record<string, unknown>,
          suggestedActions: ["Modify build", "Recalculate EMI", "Change Mumbai slot"],
        },
      };
    }
  }
}

function secondaryComponentsFromAdkState(
  st: Record<string, unknown>,
  activeComponent: string | null,
  catalogue: Catalogue,
  nextRider: RiderContext,
  nextState: GarageSessionState
): AgentResponse["secondaryComponents"] {
  const sec = st.secondaryComponent;
  if (typeof sec !== "string" || sec === activeComponent) return undefined;
  const parsed = ComponentNameSchema.safeParse(sec);
  if (!parsed.success) return undefined;
  return [
    {
      component: parsed.data,
      props: hydrateSurfaceFromState(parsed.data, catalogue, nextRider, nextState),
    },
  ];
}

function withStageGuards(
  output: GarageTurnOutput,
  input: GarageTurnInput,
  catalogue: Catalogue,
  turnTools?: string[]
): GarageTurnOutput {
  const applied = applyGarageStageGuards({
    message: input.message,
    action: input.action,
    catalogue,
    rider: output.nextRider,
    state: output.nextState,
    response: output.response,
    turnTools,
    priorLockedBikeId: input.state.bikeLockedByUser ? input.state.selectedBikeId : null,
    priorLockedVariantId: input.state.variantLockedByUser ? input.state.selectedVariantId : null,
  });
  if (!isStatelessPrivacyMode(input.privacyPolicy)) {
    writeServerSessionMemory(input.sessionId, {
      firstUserPrompt: applied.state.firstUserPrompt ?? null,
      state: applied.state,
      rider: output.nextRider,
    });
  }
  return {
    ...output,
    response: applied.response,
    nextState: applied.state,
  };
}

function withSecondaryWorkbench(output: GarageTurnOutput): GarageTurnOutput {
  if (output.response.component === "CalculatorCard") {
    return {
      ...output,
      response: { ...output.response, secondaryComponents: undefined },
    };
  }
  return { ...output, response: { ...output.response, secondaryComponents: undefined } };
}

function parseExplicitBookingSlot(lower: string): string | null {
  if (/\b10(\s*:?\s*00)?\s*am\b/.test(lower)) return "10:00 AM";
  if (/\b12(\s*:?\s*00)?\s*(pm|noon)?\b/.test(lower) && !/\b2\s*:\s*30/.test(lower)) {
    return "12:00 PM";
  }
  if (/\b2\s*:?\s*30\s*pm\b/.test(lower)) return "2:30 PM";
  if (/\b5(\s*:?\s*00)?\s*pm\b/.test(lower)) return "5:00 PM";
  if (/\b4(\s*:?\s*00)?\s*pm\b/.test(lower)) return "5:00 PM";
  return null;
}

function hydrateTurnInput(input: GarageTurnInput): GarageTurnInput {
  const stateless = isStatelessPrivacyMode(input.privacyPolicy);
  const cached = stateless ? null : readServerSessionMemory(input.sessionId);
  let state = input.state;
  let rider = input.rider;
  if (cached && (!input.state.bikeLockedByUser || !input.state.firstUserPrompt)) {
    state = {
      ...cached.state,
      ...input.state,
      bikeLockedByUser: input.state.bikeLockedByUser || cached.state.bikeLockedByUser,
      variantLockedByUser: input.state.variantLockedByUser || cached.state.variantLockedByUser,
      firstUserPrompt: input.state.firstUserPrompt ?? cached.state.firstUserPrompt,
      selectedBikeId: input.state.bikeLockedByUser
        ? input.state.selectedBikeId
        : cached.state.bikeLockedByUser
          ? cached.state.selectedBikeId
          : input.state.selectedBikeId,
      selectedVariantId: input.state.variantLockedByUser
        ? input.state.selectedVariantId
        : cached.state.variantLockedByUser
          ? cached.state.selectedVariantId
          : input.state.selectedVariantId,
    };
    rider = { ...cached.rider, ...input.rider };
  }
  if (stateless) {
    rider = { ...rider, riderName: "Rider" };
  }
  const overlaid = stateless
    ? { state, rider }
    : overlayClientMemoryOnState(state, rider, input.clientMemory);
  const effectiveRider =
    input.action === "stage_transition"
      ? { ...overlaid.rider, ...input.rider }
      : overlaid.rider;
  const firstFromClient = stateless
    ? null
    : input.clientMemory?.firstUserPrompt ??
      input.clientMemory?.authoritativeState?.firstUserPrompt;
  let firstUserPrompt = stateless
    ? null
    : overlaid.state.firstUserPrompt ?? firstFromClient ?? null;
  if (!stateless && !firstUserPrompt && input.action === "prompt" && input.message.trim()) {
    firstUserPrompt = input.message.trim();
  }
  const lock = resolveAuthoritativeBikeId({
    userMessage: input.message,
    lockedBikeId: overlaid.state.bikeLockedByUser ? overlaid.state.selectedBikeId : null,
    llmBikeId: overlaid.state.selectedBikeId,
  });
  const catalogue = getCatalogue(input.skinId ?? "re");
  const pinned = applyResolvedBikeToState(catalogue, overlaid.state, lock);
  const pinnedVariant = resolveAuthoritativeVariantId({
    catalogue,
    bikeId: pinned.selectedBikeId,
    userMessage: input.message,
    switchedBike: lock.switched,
    lockedVariantId: pinned.variantLockedByUser ? pinned.selectedVariantId : null,
    currentVariantId: pinned.selectedVariantId,
  });
  return {
    ...input,
    rider: effectiveRider,
    state: {
      ...pinned,
      selectedVariantId: pinnedVariant.variantId,
      variantLockedByUser: pinnedVariant.lockedByUser,
      firstUserPrompt,
    },
  };
}

export async function runGarageTurn(rawInput: GarageTurnInput): Promise<GarageTurnOutput> {
  const catalogue = getCatalogue(rawInput.skinId ?? "re");

  if (rawInput.action === "reset") {
    clearServerSessionMemory(rawInput.sessionId);
    if (hasLiveModelCredentials()) {
      const userId = rawInput.rider.riderName.toLowerCase() || "rider";
      const runner = getOrCreateGarageRunner(catalogue);
      await runner.sessionService.deleteSession({
        appName: ADK_APP_NAME,
        userId,
        sessionId: `${rawInput.sessionId}_${userId}`,
      });
    }
    const nextState = createNeutralInitialSessionState(catalogue, 1);
    return {
      response: buildColdWelcomeResponse(),
      nextState,
      nextRider: rawInput.rider,
      engine: "grounded-deterministic",
      activeAgent: "garage_root_orchestrator",
    };
  }

  const input = hydrateTurnInput(rawInput);

  // 1. Instant deterministic paths for cold arrival, Priya hand-off, and direct UI widget clicks
  if (
    input.action === "cold_arrival" ||
    input.action === "arrival" ||
    input.action === "stage_transition"
  ) {
    return withStageGuards(
      withSecondaryWorkbench(runDeterministicTurn(input, catalogue)),
      input,
      catalogue
    );
  }

  // 2. Strict deterministic off-script policy guard (never silently falls back to a bike)
  const offScript = checkOffScript(input.message, catalogue);
  if (offScript) {
    return {
      response: offScript,
      nextState: input.state,
      nextRider: input.rider,
      engine: "grounded-deterministic",
      activeAgent: "garage_root_orchestrator",
    };
  }

  const { nextRider: parsedPromptRider } = parseRiderUpdatesFromText(input.message, input.rider);
  const promptRider = parsedPromptRider;
  const matchmakingQuery = isShowroomMatchmakingQuery(input.message);
  const competitorQuery = isCompetitorCompareQuery(input.message) && !matchmakingQuery;
  const explicitVariantMention = detectExplicitVariantMention(
    input.message,
    input.state.selectedBikeId,
    catalogue
  );
  const explicitSingleBikeSwitch =
    isExplicitSingleBikeSelectionPrompt(input.message) &&
    !shouldForceCalculatorStage(input.message, undefined, { action: input.action }) &&
    !BOOKING_INTENT_RE.test(input.message);
  const configish =
    explicitSingleBikeSwitch ||
    (Boolean(explicitVariantMention) &&
      !shouldForceCalculatorStage(input.message, undefined, { action: input.action }) &&
      !BOOKING_INTENT_RE.test(input.message)) ||
    /\bconfigure\b|\bcolour\b|\bcolor\b|make it |accessor/i.test(input.message);

  if (configish && !competitorQuery) {
    return withStageGuards(
      withSecondaryWorkbench(
        runDeterministicTurn({ ...input, rider: promptRider }, catalogue)
      ),
      input,
      catalogue
    );
  }
  if (competitorQuery && !hasLiveModelCredentials()) {
    return {
      response: competitorOffScriptResponse(catalogue),
      nextState: input.state,
      nextRider: input.rider,
      engine: "grounded-deterministic",
      activeAgent: "garage_root_orchestrator",
    };
  }

  // 3. Route typed prompts through persistent @google/adk Multi-Agent Runner when credentials exist
  if (hasLiveModelCredentials()) {
    try {
      const runner = getOrCreateGarageRunner(catalogue);
      const stateless = isStatelessPrivacyMode(input.privacyPolicy);
      const userId = stateless
        ? "anonymous"
        : input.rider.riderName.toLowerCase() || "rider";
      const adkSessionId = stateless
        ? `stateless_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
        : `${input.sessionId || "mumbai-garage"}_${userId}`;

      const memoryBike =
        catalogue.bikes.find((b) => b.id === input.state.selectedBikeId) ?? catalogue.bikes[0];
      const memoryVariant =
        memoryBike.variants.find((v) => v.id === input.state.selectedVariantId) ??
        memoryBike.variants[0];
      const sessionMemoryBlock = formatActiveSessionMemoryBlock({
        firstUserPrompt: input.state.firstUserPrompt ?? null,
        state: input.state,
        rider: promptRider,
        bikeName: memoryBike.name,
        variantName: memoryVariant?.name,
        turnSummaries: input.clientMemory?.turnSummaries,
        privacyPolicy: input.privacyPolicy,
      });

      await ensureAdkSession(runner, userId, adkSessionId, {
        selectedBikeId: input.state.selectedBikeId,
        selectedVariantId: input.state.selectedVariantId,
        selectedAccessoryIds: input.state.selectedAccessoryIds,
        downPaymentPct: input.state.downPaymentPct,
        downPaymentInr: input.state.downPaymentInr ?? null,
        tenureMonths: input.state.tenureMonths,
        selectedDealerId: input.state.selectedDealerId,
        selectedDay: input.state.selectedDay,
        selectedSlot: input.state.selectedSlot,
        bookingReference: input.state.bookingReference,
        bikeLockedByUser: Boolean(input.state.bikeLockedByUser),
        variantLockedByUser: Boolean(input.state.variantLockedByUser),
        firstUserPrompt: input.state.firstUserPrompt ?? null,
        budgetOnRoadInr: promptRider.budgetOnRoadInr,
        city: promptRider.city,
        destination: promptRider.destination,
        travelMonth: promptRider.travelMonth,
        riderHeight: promptRider.riderHeight,
        pillion: promptRider.pillion,
        style: promptRider.style,
        riderName: promptRider.riderName,
        activeComponent: null,
        turnTools: [],
        secondaryComponent: null,
      });

      const promptPayload = JSON.stringify({
        userMessage: input.message,
        sessionMemory: sessionMemoryBlock,
        rider: promptRider,
        currentBuild: {
          bikeId: input.state.selectedBikeId,
          bikeLockedByUser: Boolean(input.state.bikeLockedByUser),
          variantId: input.state.selectedVariantId,
          accessoryIds: input.state.selectedAccessoryIds,
          downPaymentPct: input.state.downPaymentPct,
          downPaymentInr: input.state.downPaymentInr ?? null,
          tenureMonths: input.state.tenureMonths,
          dealerId: input.state.selectedDealerId,
          day: input.state.selectedDay,
          slot: input.state.selectedSlot,
        },
      });

      let assistantText = "";
      let activeAgent = "garage_root_orchestrator";

      for await (const event of runner.runAsync({
        userId,
        sessionId: adkSessionId,
        newMessage: {
          role: "user",
          parts: [{ text: promptPayload }],
        },
      })) {
        if (event.author && event.author !== "user") {
          activeAgent = event.author;
        }
        if (isFinalResponse(event)) {
          assistantText = stringifyContent(event).trim();
        }
      }

      // Read mutated session.state from ADK SessionService as single source of truth
      const updatedSession = await runner.sessionService.getSession({
        appName: ADK_APP_NAME,
        userId,
        sessionId: adkSessionId,
      });
      const st = (updatedSession?.state ?? {}) as Record<string, unknown>;

      const nextRider: RiderContext = {
        ...promptRider,
        ...(typeof st.city === "string" ? { city: st.city } : {}),
        ...(typeof st.destination === "string" ? { destination: st.destination } : {}),
        ...(typeof st.travelMonth === "string" ? { travelMonth: st.travelMonth } : {}),
        ...(typeof st.riderHeight === "string" ? { riderHeight: st.riderHeight } : {}),
        ...(typeof st.pillion === "string" ? { pillion: st.pillion } : {}),
        ...(typeof st.style === "string" ? { style: st.style } : {}),
        ...(typeof st.budgetOnRoadInr === "number" ? { budgetOnRoadInr: st.budgetOnRoadInr } : {}),
      };

      let nextState: GarageSessionState = {
        ...input.state,
        discoveryStep: 0,
        ...(typeof st.selectedBikeId === "string" ? { selectedBikeId: st.selectedBikeId } : {}),
        ...(typeof st.selectedVariantId === "string" && !input.state.variantLockedByUser
          ? { selectedVariantId: st.selectedVariantId }
          : {}),
        ...(Array.isArray(st.selectedAccessoryIds)
          ? { selectedAccessoryIds: st.selectedAccessoryIds as string[] }
          : {}),
        ...(typeof st.downPaymentPct === "number" ? { downPaymentPct: st.downPaymentPct } : {}),
        ...(typeof st.downPaymentInr === "number" ? { downPaymentInr: st.downPaymentInr } : {}),
        ...(st.downPaymentInr === null ? { downPaymentInr: null } : {}),
        ...(typeof st.tenureMonths === "number" ? { tenureMonths: st.tenureMonths } : {}),
        ...(typeof st.selectedDealerId === "string" ? { selectedDealerId: st.selectedDealerId } : {}),
        ...(st.selectedDay === "Saturday" || st.selectedDay === "Sunday"
          ? { selectedDay: st.selectedDay }
          : {}),
        ...(typeof st.selectedSlot === "string" ? { selectedSlot: st.selectedSlot } : {}),
        ...(typeof st.bookingReference === "string" ? { bookingReference: st.bookingReference } : {}),
        ...(Array.isArray(st.rankedBikeIds)
          ? { rankedBikeIds: st.rankedBikeIds as string[] }
          : {}),
        ...(typeof st.recommendedBikeId === "string"
          ? { recommendedBikeId: st.recommendedBikeId }
          : {}),
        bikeLockedByUser: Boolean(input.state.bikeLockedByUser),
        variantLockedByUser: Boolean(input.state.variantLockedByUser),
        firstUserPrompt: input.state.firstUserPrompt ?? null,
      };

      const parsedComp = ComponentNameSchema.safeParse(st.activeComponent);
      const component: ComponentName | null = competitorQuery
        ? parsedComp.success
          ? parsedComp.data
          : null
        : parsedComp.success
          ? parsedComp.data
          : null;
      if (component === "ComparisonCard") {
        nextState = syncActiveBuildToTopFit(catalogue, nextRider, nextState);
      }

      const hydratedProps = component
        ? hydrateSurfaceFromState(component, catalogue, nextRider, nextState)
        : { stageKind: "off_script" };

      const activeBike =
        catalogue.bikes.find((b) => b.id === nextState.selectedBikeId) ?? catalogue.bikes[0];

      const suggestedActions =
        component === "ComparisonCard"
          ? [`Build ${activeBike.name}`, "Estimate EMI", "Book Mumbai Test Ride"]
          : component === "ConfigCard"
          ? ["Estimate EMI", "Book Mumbai Test Ride", "View Mumbai Lineup"]
          : component === "CalculatorCard"
          ? ["Book Mumbai Test Ride", `Back to ${activeBike.name} build`, "Confirm dealer brief"]
          : component === "BookingCard"
          ? ["Confirm dealer brief", "Estimate EMI", `Adjust ${activeBike.name} build`]
          : component === "HandoffBrief"
          ? ["Modify build", "Recalculate EMI", "Change Mumbai slot"]
          : ["View Mumbai Lineup", `Build ${activeBike.name}`, "Estimate EMI"];

      const engine =
        process.env.GOOGLE_CLOUD_PROJECT && process.env.GOOGLE_APPLICATION_CREDENTIALS
          ? "google-adk-vertex"
          : "google-adk-gemini";

      if (!competitorQuery && !component) {
        return withStageGuards(
          withSecondaryWorkbench(
            runDeterministicTurn({ ...input, rider: promptRider }, catalogue)
          ),
          input,
          catalogue
        );
      }

      const turnTools = Array.isArray(st.turnTools) ? (st.turnTools as string[]) : [];
      const emiDominant = shouldForceCalculatorStage(input.message, turnTools, {
        action: input.action,
      });

      let displayMessage = assistantText || `Updated your ${nextRider.city} Garage view for ${activeBike.name}.`;
      let displayProps = hydratedProps;
      let displayComponent = component;
      const explicitVariantMention = detectExplicitVariantMention(
    input.message,
    input.state.selectedBikeId,
    catalogue
  );
  const configish =
    (Boolean(explicitVariantMention) &&
      !shouldForceCalculatorStage(input.message, undefined, { action: input.action }) &&
      !BOOKING_INTENT_RE.test(input.message)) ||
    /\bconfigure\b|\bcolour\b|\bcolor\b|make it |accessor/i.test(input.message);
      if (emiDominant) {
        displayComponent = "CalculatorCard";
        displayProps = hydrateSurfaceFromState(
          "CalculatorCard",
          catalogue,
          nextRider,
          nextState
        );
      } else if (configish) {
        displayComponent = "ConfigCard";
        displayProps = hydrateSurfaceFromState("ConfigCard", catalogue, nextRider, nextState);
      } else if (
        matchmakingQuery &&
        displayComponent !== "ConfigCard" &&
        displayComponent !== "CalculatorCard" &&
        displayComponent !== "BookingCard" &&
        displayComponent !== "HandoffBrief"
      ) {
        displayComponent = "ComparisonCard";
      }
      if (displayComponent === "ComparisonCard") {
        nextState = syncActiveBuildToTopFit(catalogue, nextRider, nextState);
        const rankedProps = buildComparisonProps(catalogue, nextRider, undefined, nextState);
        displayProps = rankedProps as unknown as Record<string, unknown>;
        const top = rankedProps.items[0];
        displayMessage = compactComparisonCopy(nextRider, top?.name ?? "this lineup", rankedProps.items[1]?.name);
      } else if (matchmakingQuery && displayComponent == null) {
        return withStageGuards(
          withSecondaryWorkbench(
            runDeterministicTurn({ ...input, rider: promptRider }, catalogue)
          ),
          input,
          catalogue
        );
      }

      const adkSecondary = secondaryComponentsFromAdkState(
        st,
        displayComponent,
        catalogue,
        nextRider,
        nextState
      );

      const adkOutput: GarageTurnOutput = {
        response: {
          assistantMessage: displayMessage,
          component: displayComponent,
          props: displayProps,
          suggestedActions: competitorQuery
            ? ["View Mumbai Lineup", `Build ${activeBike.name}`, "Estimate EMI"]
            : suggestedActions,
          ...(adkSecondary ? { secondaryComponents: adkSecondary } : {}),
        },
        nextState,
        nextRider,
        engine,
        activeAgent: competitorQuery ? "competitor_search_agent" : activeAgent,
      };
      return withStageGuards(
        withSecondaryWorkbench(adkOutput),
        input,
        catalogue,
        turnTools
      );
    } catch (err) {
      console.warn("[The Garage] ADK multi-agent fallback to deterministic router:", err);
      if (competitorQuery) {
        return {
          response: competitorOffScriptResponse(catalogue),
          nextState: input.state,
          nextRider: input.rider,
          engine: "grounded-deterministic",
          activeAgent: "garage_root_orchestrator",
        };
      }
    }
  }

  if (competitorQuery) {
    return {
      response: competitorOffScriptResponse(catalogue),
      nextState: input.state,
      nextRider: input.rider,
      engine: "grounded-deterministic",
      activeAgent: "garage_root_orchestrator",
    };
  }

  return withStageGuards(
    withSecondaryWorkbench(runDeterministicTurn(input, catalogue)),
    input,
    catalogue
  );
}
