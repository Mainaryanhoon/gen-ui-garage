import {
  buildBookingProps,
  buildCalculatorProps,
} from "@/lib/catalogue/builders";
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
}): { response: AgentResponse; state: GarageSessionState } {
  let { response, state } = input;
  const turnTools = input.turnTools ?? [];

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

  return { response, state };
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