import type { GarageSessionState, RiderContext } from "@/lib/schemas/garage";
import type { ClientMemoryPayload } from "@/lib/garage/clientMemory";

export interface PersistedGarageMemory {
  firstUserPrompt: string | null;
  state: GarageSessionState;
  rider: RiderContext;
}

const cache = new Map<string, PersistedGarageMemory>();

export function readServerSessionMemory(sessionId: string): PersistedGarageMemory | null {
  return cache.get(sessionId) ?? null;
}

export function writeServerSessionMemory(
  sessionId: string,
  memory: PersistedGarageMemory
): void {
  cache.set(sessionId, memory);
}

export function clearServerSessionMemory(sessionId: string): void {
  cache.delete(sessionId);
}

export function overlayClientMemoryOnState(
  state: GarageSessionState,
  rider: RiderContext,
  clientMemory?: ClientMemoryPayload | null
): { state: GarageSessionState; rider: RiderContext } {
  if (!clientMemory?.authoritativeState) {
    return { state, rider };
  }
  const a = clientMemory.authoritativeState;
  const nextState: GarageSessionState = {
    ...state,
    selectedBikeId: a.selectedBikeId || state.selectedBikeId,
    selectedVariantId: a.selectedVariantId || state.selectedVariantId,
    selectedAccessoryIds: a.selectedAccessoryIds ?? state.selectedAccessoryIds,
    bikeLockedByUser: a.bikeLockedByUser ?? state.bikeLockedByUser,
    variantLockedByUser: a.variantLockedByUser ?? state.variantLockedByUser,
    downPaymentInr:
      a.downPaymentInr !== undefined ? a.downPaymentInr : state.downPaymentInr,
    tenureMonths: a.tenureMonths ?? state.tenureMonths,
    firstUserPrompt:
      a.firstUserPrompt ?? clientMemory.firstUserPrompt ?? state.firstUserPrompt ?? null,
  };
  if (a.booking) {
    nextState.selectedDealerId =
      a.booking.selectedDealerId ?? nextState.selectedDealerId;
    if (a.booking.selectedDay === "Saturday" || a.booking.selectedDay === "Sunday") {
      nextState.selectedDay = a.booking.selectedDay;
    }
    nextState.selectedSlot = a.booking.selectedSlot ?? nextState.selectedSlot;
  }
  const nextRider: RiderContext = {
    ...rider,
    ...(a.city ? { city: a.city } : {}),
    ...(a.riderProfile ?? {}),
  };
  return { state: nextState, rider: nextRider };
}
