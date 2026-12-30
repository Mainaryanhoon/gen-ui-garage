"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  ChevronRight,
  Code2,
  MapPin,
  RotateCcw,
  Shield,
} from "lucide-react";
import { ArrivalBikeCarousel } from "@/components/garage/ArrivalBikeCarousel";
import { GarageLoader } from "@/components/garage/GarageLoader";
import { BookingCard } from "@/components/garage/BookingCard";
import { BrandMark } from "@/components/garage/BrandMark";
import { ShowroomCopy } from "@/components/garage/ShowroomCopy";
import { BtrReadinessBar } from "@/components/garage/BtrReadinessBar";
import { CalculatorCard } from "@/components/garage/CalculatorCard";
import { ComparisonCard } from "@/components/garage/ComparisonCard";
import { ConfigCard } from "@/components/garage/ConfigCard";
import { HandoffBrief } from "@/components/garage/HandoffBrief";
import { IntentDock } from "@/components/garage/IntentDock";
import { RiderContextPills } from "@/components/garage/RiderContextPills";
import { TechDrawer } from "@/components/garage/TechDrawer";
import {
  buildBookingProps,
  buildBtrReadiness,
  buildCalculatorProps,
  buildComparisonProps,
  buildConfigProps,
  buildHandoffBriefProps,
  computeOnRoadBreakdown,
  formatInr,
} from "@/lib/catalogue/builders";
import type { StudioInspectVariant } from "@/components/garage/StudioInspectModal";
import {
  clearAllGarageSnapshots,
  loadGarageSnapshot,
  saveGarageSnapshot,
} from "@/lib/garage/sessionStorage";
import type { CohortPreset, CohortQuickAction } from "@/lib/garage/cohorts";
import { safeUuid } from "@/lib/garage/safeId";
import { useGarageMemory } from "@/hooks/useGarageMemory";
import type { AuthoritativeSessionState } from "@/lib/garage/clientMemory";
import { snapshotLabelForStage } from "@/lib/garage/stageGuards";
import { buildAccessorySelectionForBike } from "@/lib/garage/smartRecommendations";
import {
  AgentResponse,
  BookingCardProps,
  CalculatorCardProps,
  Catalogue,
  ComparisonCardProps,
  ComponentName,
  ConfigCardProps,
  GarageSessionState,
  HandoffBriefProps,
  RiderContext,
  ThemeConfig,
} from "@/lib/schemas/garage";

interface Props {
  catalogue: Catalogue;
  theme: ThemeConfig;
  initialRider: RiderContext;
  initialState: GarageSessionState;
  initialResponse: AgentResponse;
  embedded?: boolean;
  /** True when Full Garage view — use full width/height, not split-column compact */
  fullGarage?: boolean;
  hideInternalDock?: boolean;
  resetNonce?: number;
  cohortPreset?: CohortPreset;
  cohortNonce?: number;
  onOpenConsentModal?: () => void;
  externalStepTrigger?: { step: 1 | 2 | 3 | 4; nonce: number } | null;
  externalPromptTrigger?: { id: string; text: string } | null;
  onMirrorToLegacyChat?: (payload: { userText: string }) => void;
  onUserActivity?: () => void;
  onBusyChange?: (busy: boolean) => void;
  onRiderChange?: (rider: RiderContext) => void;
  onBuildContextChange?: (ctx: { selectedBikeId?: string; selectedVariantId?: string }) => void;
  onStageSurfaceChange?: (payload: {
    component: ComponentName | null;
    stageKind?: string;
  }) => void;
}

interface StoredSnapshot {
  rider: RiderContext;
  sessionState: GarageSessionState;
  agentResponse: AgentResponse;
  engineUsed: string;
  activeAgent: string;
  adkSessionSuffix?: string;
}

const STAGE_TABS: Array<{ id: ComponentName; label: string }> = [
  { id: "ComparisonCard", label: "Lineup" },
  { id: "ConfigCard", label: "Build" },
  { id: "CalculatorCard", label: "EMI" },
  { id: "BookingCard", label: "Test Ride" },
  { id: "HandoffBrief", label: "Showroom Brief" },
];

export function GarageStage({
  catalogue,
  theme,
  initialRider,
  initialState,
  initialResponse,
  embedded = false,
  fullGarage = false,
  hideInternalDock = false,
  resetNonce = 0,
  cohortPreset,
  cohortNonce = 0,
  onOpenConsentModal,
  externalStepTrigger = null,
  externalPromptTrigger = null,
  onMirrorToLegacyChat,
  onUserActivity,
  onBusyChange,
  onRiderChange,
  onBuildContextChange,
  onStageSurfaceChange,
}: Props) {
  const sessionKey = useMemo(
    () => (initialRider.riderName !== "Rider" ? `handoff_${initialRider.riderName.toLowerCase()}` : "cold_mumbai"),
    [initialRider.riderName]
  );

  const [rider, setRider] = useState<RiderContext>(initialRider);
  const [sessionState, setSessionState] = useState<GarageSessionState>(initialState);
  const [agentResponse, setAgentResponse] = useState<AgentResponse>(initialResponse);
  const [engineUsed, setEngineUsed] = useState<string>("grounded-deterministic");
  const [activeAgent, setActiveAgent] = useState<string>("garage_root_orchestrator");
  const [hydratedStorage, setHydratedStorage] = useState(false);
  const [promptInput, setPromptInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [techDrawerOpen, setTechDrawerOpen] = useState(false);
  const lastExtPromptId = useRef<string | null>(null);
  const lastResetNonce = useRef(resetNonce);
  const sessionStateRef = useRef(sessionState);
  const pendingExtPrompt = useRef<string | null>(null);
  const [clientSessionNonce, setClientSessionNonce] = useState(() => safeUuid());
  const restoringFromBack = useRef(false);
  const lastPromptRef = useRef<string | undefined>(undefined);
  const lastCohortNonce = useRef(0);

  const storageAllowed = cohortPreset?.privacyPolicy.storageAllowed ?? true;
  const memory = useGarageMemory(`${sessionKey}_${clientSessionNonce}`, storageAllowed);

  useEffect(() => {
    sessionStateRef.current = sessionState;
  }, [sessionState]);

  function toAuthoritativeState(
    nextState: GarageSessionState,
    nextRider: RiderContext
  ): AuthoritativeSessionState {
    return {
      firstUserPrompt: nextState.firstUserPrompt ?? null,
      selectedBikeId: nextState.selectedBikeId,
      bikeLockedByUser: Boolean(nextState.bikeLockedByUser),
      selectedVariantId: nextState.selectedVariantId,
      variantLockedByUser: Boolean(nextState.variantLockedByUser),
      selectedAccessoryIds: nextState.selectedAccessoryIds,
      city: nextRider.city,
      downPaymentInr: nextState.downPaymentInr ?? null,
      tenureMonths: nextState.tenureMonths,
      riderProfile: {
        riderName: nextRider.riderName,
        destination: nextRider.destination,
        travelMonth: nextRider.travelMonth,
        riderHeight: nextRider.riderHeight,
        pillion: nextRider.pillion,
        budgetOnRoadInr: nextRider.budgetOnRoadInr,
      },
      booking: {
        selectedDealerId: nextState.selectedDealerId,
        selectedDay: nextState.selectedDay,
        selectedSlot: nextState.selectedSlot,
      },
    };
  }

  useEffect(() => {
    onBusyChange?.(isSending);
  }, [isSending, onBusyChange]);

  useEffect(() => {
    onRiderChange?.(rider);
  }, [rider, onRiderChange]);

  useEffect(() => {
    const hasActiveBike =
      agentResponse.component !== null ||
      Boolean(sessionState.bikeLockedByUser) ||
      Boolean(sessionState.variantLockedByUser);
    onBuildContextChange?.(
      hasActiveBike
        ? {
            selectedBikeId: sessionState.selectedBikeId,
            selectedVariantId: sessionState.selectedVariantId,
          }
        : {}
    );
  }, [
    agentResponse.component,
    onBuildContextChange,
    sessionState.bikeLockedByUser,
    sessionState.selectedBikeId,
    sessionState.selectedVariantId,
    sessionState.variantLockedByUser,
  ]);

  // Restore persisted sessionSnapshot from sessionStorage on mount
  useEffect(() => {
    if (!storageAllowed || (cohortNonce > 0 && lastCohortNonce.current !== cohortNonce)) {
      clearAllGarageSnapshots();
      queueMicrotask(() => setHydratedStorage(true));
      return;
    }
    const saved = loadGarageSnapshot<StoredSnapshot>(sessionKey);
    queueMicrotask(() => {
      if (saved && saved.sessionState && saved.agentResponse && saved.rider) {
        setRider(saved.rider);
        setSessionState(saved.sessionState);
        setAgentResponse(saved.agentResponse);
        if (saved.engineUsed) setEngineUsed(saved.engineUsed);
        if (saved.activeAgent) setActiveAgent(saved.activeAgent);
        if (saved.adkSessionSuffix) setClientSessionNonce(saved.adkSessionSuffix);
      }
      setHydratedStorage(true);
    });
  }, [cohortNonce, sessionKey, storageAllowed]);

  // Persist active session state to sessionStorage
  useEffect(() => {
    if (!hydratedStorage) return;
    if (cohortNonce > 0 && lastCohortNonce.current !== cohortNonce) return;
    if (!storageAllowed) {
      clearAllGarageSnapshots();
      return;
    }
    saveGarageSnapshot<StoredSnapshot>(sessionKey, {
      rider,
      sessionState,
      agentResponse,
      engineUsed,
      activeAgent,
      adkSessionSuffix: clientSessionNonce,
    });
  }, [
    activeAgent,
    agentResponse,
    clientSessionNonce,
    cohortNonce,
    engineUsed,
    hydratedStorage,
    rider,
    sessionKey,
    sessionState,
    storageAllowed,
  ]);

  useEffect(() => {
    if (!cohortPreset || cohortNonce === 0 || cohortNonce === lastCohortNonce.current) return;
    lastCohortNonce.current = cohortNonce;
    const previousSessionId = `${sessionKey}_${clientSessionNonce}`;
    const nextNonce = safeUuid();
    clearAllGarageSnapshots();
    queueMicrotask(() => {
      setClientSessionNonce(nextNonce);
      memory.clearMemory(`${sessionKey}_${nextNonce}`);
      setRider(cohortPreset.rider);
      setSessionState(cohortPreset.state);
      setAgentResponse(cohortPreset.arrivalResponse);
      setEngineUsed("grounded-deterministic");
      setActiveAgent("garage_root_orchestrator");
      setPromptInput("");
      lastPromptRef.current = undefined;
    });
    void fetch("/api/garage", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId: previousSessionId,
        skinId: catalogue.skinId,
        message: "",
        action: "reset",
        rider,
        state: cohortPreset.state,
        privacyPolicy: cohortPreset.privacyPolicy,
      }),
    }).catch(() => undefined);
  }, [catalogue.skinId, clientSessionNonce, cohortNonce, cohortPreset, memory, rider, sessionKey]);

  useEffect(() => {
    onStageSurfaceChange?.({
      component: agentResponse.component,
      stageKind:
        typeof agentResponse.props?.stageKind === "string"
          ? agentResponse.props.stageKind
          : undefined,
    });
  }, [agentResponse.component, agentResponse.props, onStageSurfaceChange]);

  // Shift + J hidden technical mode shortcut
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.shiftKey && (e.key === "J" || e.key === "j")) {
        const target = e.target as HTMLElement | null;
        const isTyping =
          target &&
          (target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.isContentEditable);
        if (!isTyping) {
          e.preventDefault();
          setTechDrawerOpen((prev) => !prev);
        }
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const syncWithServer = useCallback(
    async (payload: {
      message: string;
      action: "prompt" | "stage_transition";
      targetComponent?: ComponentName;
      nextState: GarageSessionState;
      nextRider?: RiderContext;
    }) => {
      setIsSending(true);
      try {
        const liveState = payload.nextState;
        const liveRider = payload.nextRider ?? rider;
        const res = await fetch("/api/garage", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId: `${sessionKey}_${clientSessionNonce}`,
            skinId: catalogue.skinId,
            message: payload.message,
            action: payload.action,
            targetComponent: payload.targetComponent,
            rider: liveRider,
            state: liveState,
            ...(cohortPreset
              ? { privacyPolicy: cohortPreset.privacyPolicy }
              : {}),
            ...((cohortPreset?.privacyPolicy.storageAllowed ?? true)
              ? {
                  clientMemory: {
                    ...(memory.clientMemory ?? {}),
                    firstUserPrompt:
                      liveState.firstUserPrompt ?? memory.clientMemory?.firstUserPrompt ?? null,
                    turnSummaries: memory.turnSummaries,
                    authoritativeState: {
                      ...(memory.clientMemory?.authoritativeState ?? {}),
                      ...toAuthoritativeState(liveState, liveRider),
                    },
                  },
                }
              : {}),
          }),
        });
        if (!res.ok) return;
        const json = await res.json();
        if (json.response) {
          const resp = json.response as AgentResponse;
          if (resp.component === "CalculatorCard" || resp.component === "BookingCard") {
            resp.secondaryComponents = undefined;
          }
          setAgentResponse(resp);
        }
        if (json.nextState) setSessionState(json.nextState);
        if (json.nextRider) setRider(json.nextRider);
        if (json.engine) setEngineUsed(json.engine);
        if (json.activeAgent) setActiveAgent(json.activeAgent);
        if (!restoringFromBack.current && json.response) {
          const resp = json.response as AgentResponse;
          const nextSt = (json.nextState ?? liveState) as GarageSessionState;
          const nextRd = (json.nextRider ?? liveRider) as RiderContext;
          const bike = catalogue.bikes.find((b) => b.id === nextSt.selectedBikeId);
          memory.pushSnapshot({
            label: snapshotLabelForStage(
              resp.component,
              bike?.name,
              typeof resp.props?.stageKind === "string" ? resp.props.stageKind : undefined
            ),
            userPrompt: lastPromptRef.current,
            assistantMessage: resp.assistantMessage,
            component: resp.component ?? "DiscoveryCard",
            props: resp.props,
            authoritativeState: toAuthoritativeState(nextSt, nextRd),
          });
        }
        restoringFromBack.current = false;
      } finally {
        setIsSending(false);
      }
    },
    [catalogue.bikes, catalogue.skinId, clientSessionNonce, cohortPreset, memory, rider, sessionKey]
  );

  function handleCohortQuickAction(quickAction: CohortQuickAction) {
    onUserActivity?.();
    const nextState: GarageSessionState = {
      ...sessionState,
      discoveryStep: 0,
      ...(quickAction.bikeId
        ? { selectedBikeId: quickAction.bikeId, bikeLockedByUser: true }
        : {}),
      ...(quickAction.variantId
        ? { selectedVariantId: quickAction.variantId, variantLockedByUser: true }
        : {}),
      ...(quickAction.accessoryIds ? { selectedAccessoryIds: quickAction.accessoryIds } : {}),
      ...(quickAction.dealerId ? { selectedDealerId: quickAction.dealerId } : {}),
    };
    onMirrorToLegacyChat?.({ userText: quickAction.mirrorPrompt });
    handleTransition(quickAction.targetComponent, nextState);
  }

  // Instant client-side data-model bindings for sliders, colourways, accessories, and slots
  const updateLocalStage = useCallback(
    (
      updater: (prev: GarageSessionState) => GarageSessionState,
      activeComponent: ComponentName,
      messageOverride?: string,
      surfaceComponent: ComponentName = activeComponent
    ) => {
      setSessionState((prev) => {
        const next = updater(prev);
        let nextProps: Record<string, unknown> = {};
        let msg = messageOverride ?? agentResponse.assistantMessage;

        if (activeComponent === "ConfigCard") {
          const cfg = buildConfigProps(catalogue, rider, next);
          nextProps = cfg as unknown as Record<string, unknown>;
          msg = `${cfg.bike.name} in ${cfg.selectedVariant.name} updated to ${formatInr(cfg.breakdown.totalOnRoadInr)} on-road in ${rider.city}.`;
        } else if (activeComponent === "CalculatorCard") {
          const calc = buildCalculatorProps(catalogue, rider, next);
          nextProps = calc as unknown as Record<string, unknown>;
          msg = `Monthly EMI updated to ${formatInr(calc.monthlyEmiInr)}/month over ${calc.tenureMonths} months (${Math.round(calc.downPaymentPct * 100)}% down payment).`;
        } else if (activeComponent === "BookingCard") {
          const booking = buildBookingProps(catalogue, rider, next);
          nextProps = booking as unknown as Record<string, unknown>;
          const dealer = booking.dealers.find((d) => d.id === booking.selectedDealerId);
          msg = `Selected ${dealer?.name ?? "Mumbai showroom"} on ${booking.selectedDay} at ${booking.selectedSlot ?? "next open slot"}.`;
        } else if (activeComponent === "HandoffBrief") {
          const brief = buildHandoffBriefProps(catalogue, rider, next);
          next.bookingReference = brief.bookingReference;
          nextProps = brief as unknown as Record<string, unknown>;
          msg = `Reservation ${brief.bookingReference} locked for ${brief.dealer.name} on ${brief.day} at ${brief.slot}.`;
        } else if (activeComponent === "ComparisonCard") {
          nextProps = buildComparisonProps(catalogue, rider) as unknown as Record<string, unknown>;
        }

        setAgentResponse((prevResp) => ({
          ...prevResp,
          assistantMessage: msg,
          component: surfaceComponent,
          props:
            surfaceComponent === activeComponent
              ? nextProps
              : prevResp.component === surfaceComponent
                ? prevResp.props
                : nextProps,
          secondaryComponents:
            surfaceComponent === "CalculatorCard" ? undefined : prevResp.secondaryComponents,
        }));

        return next;
      });
    },
    [agentResponse.assistantMessage, catalogue, rider]
  );

  function handleTransition(target: ComponentName, nextStateOverride?: GarageSessionState) {
    const stateToUse = { ...(nextStateOverride ?? sessionState), discoveryStep: 0 };
    setSessionState(stateToUse);
    void syncWithServer({
      message: `Switch stage to ${target}`,
      action: "stage_transition",
      targetComponent: target,
      nextState: stateToUse,
    });
  }

  function dispatchPrompt(trimmed: string, mirror: boolean) {
    if (!trimmed) return;
    onUserActivity?.();
    setPromptInput("");
    lastPromptRef.current = trimmed;
    if (mirror) onMirrorToLegacyChat?.({ userText: trimmed });
    void syncWithServer({
      message: trimmed,
      action: "prompt",
      nextState: sessionStateRef.current,
    });
  }

  function handlePromptSubmit(e: FormEvent) {
    e.preventDefault();
    dispatchPrompt(promptInput.trim(), true);
  }

  function handleChipClick(chip: string) {
    if (isSending) return;
    onUserActivity?.();
    lastPromptRef.current = chip;
    onMirrorToLegacyChat?.({ userText: chip });
    void syncWithServer({
      message: chip,
      action: "prompt",
      nextState: sessionState,
    });
  }

  useEffect(() => {
    if (!externalStepTrigger) return;
    const map = {
      1: "ComparisonCard",
      2: "ConfigCard",
      3: "CalculatorCard",
      4: "BookingCard",
    } as const;
    const target = map[externalStepTrigger.step];
    queueMicrotask(() => {
      handleTransition(target);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalStepTrigger?.nonce, externalStepTrigger?.step]);

  useEffect(() => {
    if (!externalPromptTrigger?.text) return;
    if (lastExtPromptId.current === externalPromptTrigger.id) return;
    lastExtPromptId.current = externalPromptTrigger.id;
    pendingExtPrompt.current = externalPromptTrigger.text;
    if (!hydratedStorage) return;
    const text = pendingExtPrompt.current;
    pendingExtPrompt.current = null;
    if (text) {
      queueMicrotask(() => {
        dispatchPrompt(text, false);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalPromptTrigger?.id, externalPromptTrigger?.text, hydratedStorage]);

  useEffect(() => {
    if (!hydratedStorage || !pendingExtPrompt.current) return;
    const text = pendingExtPrompt.current;
    pendingExtPrompt.current = null;
    queueMicrotask(() => {
      dispatchPrompt(text, false);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydratedStorage]);

  const handleReset = useCallback(() => {
    const previousSessionId = `${sessionKey}_${clientSessionNonce}`;
    const nextNonce = safeUuid();
    const useCohortPreset = cohortPreset && cohortNonce > 0;
    const baseRider = useCohortPreset ? cohortPreset.rider : initialRider;
    const baseState = useCohortPreset ? cohortPreset.state : initialState;
    const baseResponse = useCohortPreset ? cohortPreset.arrivalResponse : initialResponse;
    clearAllGarageSnapshots();
    setClientSessionNonce(nextNonce);
    memory.clearMemory(`${sessionKey}_${nextNonce}`);
    setRider(baseRider);
    setSessionState(baseState);
    setAgentResponse(baseResponse);
    setEngineUsed("grounded-deterministic");
    setActiveAgent("garage_root_orchestrator");
    setPromptInput("");
    lastPromptRef.current = undefined;
    void fetch("/api/garage", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId: previousSessionId,
        skinId: catalogue.skinId,
        message: "",
        action: "reset",
        rider: baseRider,
        state: baseState,
        ...(cohortPreset ? { privacyPolicy: cohortPreset.privacyPolicy } : {}),
      }),
    }).catch(() => undefined);
  }, [
    catalogue.skinId,
    clientSessionNonce,
    cohortNonce,
    cohortPreset,
    initialResponse,
    initialRider,
    initialState,
    memory,
    sessionKey,
  ]);

  useEffect(() => {
    if (!resetNonce || resetNonce === lastResetNonce.current) return;
    lastResetNonce.current = resetNonce;
    queueMicrotask(() => {
      handleReset();
    });
  }, [handleReset, resetNonce]);

  function handleGoBack() {
    const target = memory.goBack();
    if (!target) return;
    restoringFromBack.current = true;
    const restored: GarageSessionState = {
      ...sessionState,
      selectedBikeId: target.authoritativeState.selectedBikeId || sessionState.selectedBikeId,
      selectedVariantId:
        target.authoritativeState.selectedVariantId || sessionState.selectedVariantId,
      selectedAccessoryIds: target.authoritativeState.selectedAccessoryIds,
      bikeLockedByUser: target.authoritativeState.bikeLockedByUser,
      variantLockedByUser: Boolean(target.authoritativeState.variantLockedByUser),
      downPaymentInr: target.authoritativeState.downPaymentInr,
      tenureMonths: target.authoritativeState.tenureMonths,
      firstUserPrompt: target.authoritativeState.firstUserPrompt,
      selectedDealerId: target.authoritativeState.booking?.selectedDealerId ?? sessionState.selectedDealerId,
      selectedDay:
        target.authoritativeState.booking?.selectedDay === "Sunday" ? "Sunday" : "Saturday",
      selectedSlot: target.authoritativeState.booking?.selectedSlot ?? null,
    };
    const restoredRider: RiderContext = {
      ...rider,
      ...(target.authoritativeState.city ? { city: target.authoritativeState.city } : {}),
      ...(target.authoritativeState.riderProfile ?? {}),
    };
    setRider(restoredRider);
    setSessionState(restored);
    const restoredComponent =
      target.component === "DiscoveryCard" || target.component === "null"
        ? null
        : (target.component as ComponentName);
    setAgentResponse({
      assistantMessage: target.assistantMessage,
      component: restoredComponent,
      props: target.props,
      suggestedActions: agentResponse.suggestedActions,
    });
    const map = {
      ComparisonCard: "ComparisonCard",
      ConfigCard: "ConfigCard",
      CalculatorCard: "CalculatorCard",
      BookingCard: "BookingCard",
      HandoffBrief: "HandoffBrief",
    } as const;
    const targetComp = restoredComponent && restoredComponent in map ? restoredComponent : "ComparisonCard";
    void syncWithServer({
      message: `Restore stage ${target.label}`,
      action: "stage_transition",
      targetComponent: targetComp,
      nextState: restored,
      nextRider: restoredRider,
    });
  }

  function handleRiderContextChange(nextRider: RiderContext) {
    setRider(nextRider);
    const target: ComponentName =
      agentResponse.component && agentResponse.component !== null
        ? agentResponse.component
        : "ComparisonCard";
    void syncWithServer({
      message: "Rider context updated",
      action: "stage_transition",
      targetComponent: target,
      nextState: sessionState,
      nextRider,
    });
  }

  function handleSelectBike(bikeId: string) {
    const bike = catalogue.bikes.find((b) => b.id === bikeId);
    if (!bike) return;
    const compatibleAccs = sessionState.selectedAccessoryIds.filter((id) =>
      catalogue.accessories.some(
        (a) => a.id === id && a.compatible_bike_ids.includes(bike.id)
      )
    );
    const nextState: GarageSessionState = {
      ...sessionState,
      discoveryStep: 0,
      selectedBikeId: bike.id,
      selectedVariantId: bike.variants[0].id,
      selectedAccessoryIds: compatibleAccs,
      bikeLockedByUser: true,
      variantLockedByUser: false,
    };
    setSessionState(nextState);
    const target: ComponentName =
      agentResponse.component && agentResponse.component !== "ComparisonCard"
        ? agentResponse.component
        : "ConfigCard";
    handleTransition(target, nextState);
  }

  function handleLockWeekend() {
    const snap = buildBtrReadiness(catalogue, rider, sessionState);
    const nextState: GarageSessionState = {
      ...sessionState,
      selectedDealerId: snap.dealerId,
      selectedDay: snap.day,
      selectedSlot: snap.slot,
    };
    onMirrorToLegacyChat?.({ userText: "Book a test ride this Saturday in Mumbai" });
    handleTransition("BookingCard", nextState);
  }

  const activeBikeObj = useMemo(
    () => catalogue.bikes.find((b) => b.id === sessionState.selectedBikeId) ?? catalogue.bikes[0],
    [catalogue.bikes, sessionState.selectedBikeId]
  );
  const activeVariantObj = useMemo(
    () =>
      activeBikeObj.variants.find((v) => v.id === sessionState.selectedVariantId) ??
      activeBikeObj.variants[0],
    [activeBikeObj.variants, sessionState.selectedVariantId]
  );

  const techPayload = useMemo(
    () => ({
      engine: engineUsed,
      activeAgent,
      cityAnchor: catalogue.city,
      cohortGovernance: cohortPreset
        ? {
            cohort: cohortPreset.id,
            label: cohortPreset.label,
            privacyPolicy: cohortPreset.privacyPolicy,
            activeSignals: cohortPreset.activeSignals,
          }
        : undefined,
      riderContext: rider,
      sessionState,
      activeSurface: agentResponse,
    }),
    [activeAgent, agentResponse, catalogue.city, cohortPreset, engineUsed, rider, sessionState]
  );

  const isDiscovery =
    agentResponse.component === null &&
    agentResponse.props?.stageKind === "discovery";

  const showBtr =
    agentResponse.component === "ComparisonCard" ||
    agentResponse.component === "ConfigCard" ||
    agentResponse.component === "CalculatorCard";

  const btrSnapshot = useMemo(
    () => buildBtrReadiness(catalogue, rider, sessionState),
    [catalogue, rider, sessionState]
  );

  const dockChips = useMemo(() => {
    const chips = [...agentResponse.suggestedActions];
    const pull = [`Build ${activeBikeObj.name}`, "Estimate EMI", "Book Mumbai Test Ride"];
    for (const item of pull) {
      if (chips.length >= 4) break;
      if (!chips.includes(item)) chips.push(item);
    }
    return chips.slice(0, 4);
  }, [activeBikeObj.name, agentResponse.suggestedActions]);

  const editorialEyebrow = [
    rider.destination,
    rider.travelMonth !== "Flexible" ? rider.travelMonth : null,
    rider.riderHeight !== "Standard" ? rider.riderHeight : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const surfaceCompact = embedded && !fullGarage;
  const surfaceWide = fullGarage;

  const studioPackForBike = useCallback(
    (bikeId: string, variantId?: string) => {
      const bike = catalogue.bikes.find((b) => b.id === bikeId);
      if (!bike) return null;
      const variants: StudioInspectVariant[] = bike.variants.map((v) => ({
        id: v.id,
        name: v.name,
        hex: v.hex,
        imageUrl: v.image_url || bike.hero_image_url,
      }));
      const activeVar =
        bike.variants.find((v) => v.id === variantId) ?? bike.variants[0];
      const onRoad = computeOnRoadBreakdown(
        catalogue,
        activeVar.ex_showroom_inr,
        0,
        rider.city
      );
      return {
        modelName: bike.name,
        variantName: activeVar.name,
        imageUrl: activeVar.image_url || bike.hero_image_url,
        onRoadPriceLabel: `On-road ${rider.city}: ${formatInr(onRoad.totalOnRoadInr)}`,
        variants,
        activeVariantId: activeVar.id,
      };
    },
    [catalogue, rider.city]
  );

  const bookingFinanceSummary = useMemo(() => {
    if (agentResponse.component !== "BookingCard") return undefined;
    const calc = buildCalculatorProps(catalogue, rider, sessionState);
    return {
      downPaymentInr: calc.downPaymentInr,
      monthlyEmiInr: calc.monthlyEmiInr,
      tenureMonths: calc.tenureMonths,
    };
  }, [agentResponse.component, catalogue, rider, sessionState]);

  return (
    <div
      className={`relative flex min-w-0 flex-col bg-[#090909] text-[#f3f3f0] ${
        embedded ? "h-full min-h-0 overflow-hidden" : "min-h-dvh"
      }`}
    >
      {isSending && (
        <GarageLoader label="Tailoring your setup..." fullscreen={!embedded} />
      )}
      {!embedded && <div className="h-1 w-full bg-[#d52820]" aria-hidden="true" />}

      <header className="border-b border-[#292929] bg-[#111111]">
        {!embedded && (
          <div className="mx-auto flex h-[62px] max-w-7xl items-center justify-between gap-3 px-[4.1%]">
            <div className="flex items-center gap-3">
              <BrandMark />
              <span className="h-4 w-px bg-[#353535]" aria-hidden="true" />
              <h1 className="font-display text-lg font-semibold tracking-tight text-[#f3f3f0]">
                {theme.experienceTitle}
              </h1>
            </div>

            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 border border-[#353535] bg-[#171717] px-2.5 py-1 text-xs font-medium text-[#efefec]">
                <MapPin className="h-3.5 w-3.5 text-[#d52820]" aria-hidden="true" />
                <span>{rider.city}</span>
              </span>

              <button
                type="button"
                onClick={handleReset}
                aria-label="Reset session"
                className="inline-flex items-center gap-1.5 border border-[#353535] bg-[#171717] px-2.5 py-1 text-[11px] font-medium text-[#aaa9a5] hover:border-[#d52820] hover:text-[#f3f3f0] transition-colors cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                <span>Reset</span>
              </button>

              <button
                type="button"
                onClick={() => setTechDrawerOpen(true)}
                aria-label="Open live spec inspector (Shift + J)"
                className="inline-flex items-center gap-1.5 border border-[#353535] bg-[#171717] px-2.5 py-1 font-mono text-[11px] text-[#aaa9a5] hover:border-[#c2aa67] hover:text-[#c2aa67] transition-colors cursor-pointer"
              >
                <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span title="⇧J">Tech Mode</span>
              </button>
            </div>
          </div>
        )}

        <div className={embedded ? "min-w-0 shrink-0 bg-[#0e0e0e]" : "min-w-0 border-t border-[#292929] bg-[#0e0e0e]"}>
          <div
            className={`flex min-w-0 flex-wrap items-center justify-between gap-3 px-4 py-2 sm:px-6 ${
              embedded ? "w-full" : "mx-auto max-w-7xl"
            }`}
          >
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#b3b3b3]">
              <RiderContextPills
                rider={rider}
                catalogue={catalogue}
                selectedBikeId={sessionState.selectedBikeId}
                compactSplit={embedded && !fullGarage}
                onChange={handleRiderContextChange}
                onSelectBike={handleSelectBike}
              />
              {!isDiscovery && (
                <span className="text-[#f5f5f5] font-medium">
                  {activeBikeObj.name} ({activeVariantObj.name})
                </span>
              )}
            </div>

            {!embedded && (
              <nav aria-label="Garage stage steps" className="flex flex-wrap items-center gap-1">
                {STAGE_TABS.map((tab) => {
                  const active = agentResponse.component === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      aria-current={active ? "step" : undefined}
                      onClick={() => handleTransition(tab.id)}
                      className={`px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider transition-colors cursor-pointer ${
                        active
                          ? "bg-[#d52820] text-white"
                          : "border border-[#353535] bg-[#171717] text-[#aaa9a5] hover:border-[#c2aa67] hover:text-[#f3f3f0]"
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </nav>
            )}
          </div>
        </div>
      </header>

      {/* Main Morphing Stage */}
      <main
        className={`flex w-full min-h-0 min-w-0 flex-1 flex-col overflow-y-auto overflow-x-auto ${
          embedded
            ? fullGarage
              ? "gap-2 px-3 pt-4 pb-10 sm:px-5"
              : "justify-stretch gap-2 px-4 pt-4 pb-10 sm:px-6"
            : "mx-auto max-w-7xl justify-start gap-5 px-4 pt-4 pb-10 sm:px-6"
        }`}
      >
        {!(isDiscovery && fullGarage) && (
          <div
            aria-live="polite"
            className={`space-y-1 ${fullGarage && !isDiscovery ? "shrink-0" : ""}`}
          >
            <div className="flex flex-wrap items-center gap-2">
              {memory.canGoBack && (
                <button
                  type="button"
                  data-testid="garage-back-btn"
                  onClick={handleGoBack}
                  className="inline-flex items-center gap-1 rounded border border-white/15 bg-white/5 px-2 py-0.5 text-[10px] font-medium text-neutral-200 transition hover:border-amber-400/50 hover:text-amber-200 cursor-pointer"
                >
                  ← Back{memory.previousLabel ? ` · ${memory.previousLabel}` : ""}
                </button>
              )}
              <p className="re-eyebrow text-[#c2aa67]">
                {editorialEyebrow || `${rider.city} Showroom`}
              </p>
            </div>
            <ShowroomCopy
              text={agentResponse.assistantMessage}
              compact={surfaceCompact || (fullGarage && !isDiscovery)}
            />
          </div>
        )}

        {showBtr && <BtrReadinessBar snapshot={btrSnapshot} onLockWeekend={handleLockWeekend} />}

        {/* Dynamic Surface Allowlist */}
        {agentResponse.component === "ComparisonCard" && (
          <ComparisonCard
            data={agentResponse.props as unknown as ComparisonCardProps}
            theme={theme}
            compact={surfaceCompact}
            wide={surfaceWide}
            getStudioPack={(bikeId) => studioPackForBike(bikeId)}
            selectedBikeId={sessionState.selectedBikeId}
            onSelectBikeForConfig={(bikeId) => {
              const bike = catalogue.bikes.find((b) => b.id === bikeId) ?? catalogue.bikes[0];
              const rec = buildAccessorySelectionForBike({
                bike,
                accessories: catalogue.accessories,
                destination: rider.destination,
                travelMonth: rider.travelMonth,
                riderHeight: rider.riderHeight,
                pillion: rider.pillion,
              });
              const nextState: GarageSessionState = {
                ...sessionState,
                discoveryStep: 0,
                selectedBikeId: bike.id,
                selectedVariantId: bike.variants[0].id,
                selectedAccessoryIds: rec.smartSelectedIds,
                bikeLockedByUser: true,
                variantLockedByUser: false,
              };
              onMirrorToLegacyChat?.({
                userText: "Can I configure this bike with accessories?",
              });
              handleTransition("ConfigCard", nextState);
            }}
            onSelectBikeForBooking={(bikeId) => {
              const bike = catalogue.bikes.find((b) => b.id === bikeId) ?? catalogue.bikes[0];
              const nextState: GarageSessionState = {
                ...sessionState,
                discoveryStep: 0,
                selectedBikeId: bike.id,
                selectedVariantId: bike.variants[0].id,
                bikeLockedByUser: true,
                variantLockedByUser: false,
              };
              onMirrorToLegacyChat?.({
                userText: "Book a test ride this Saturday in Mumbai",
              });
              handleTransition("BookingCard", nextState);
            }}
          />
        )}

        {agentResponse.component === "ConfigCard" && (
          <ConfigCard
            data={agentResponse.props as unknown as ConfigCardProps}
            theme={theme}
            compact={surfaceCompact}
            wide={surfaceWide}
            riderHeight={rider.riderHeight}
            onSelectVariant={(variantId) => {
              updateLocalStage(
                (prev) => ({
                  ...prev,
                  selectedVariantId: variantId,
                  variantLockedByUser: true,
                }),
                "ConfigCard"
              );
            }}
            onToggleAccessory={(accessoryId) => {
              updateLocalStage((prev) => {
                const exists = prev.selectedAccessoryIds.includes(accessoryId);
                return {
                  ...prev,
                  selectedAccessoryIds: exists
                    ? prev.selectedAccessoryIds.filter((id) => id !== accessoryId)
                    : [...prev.selectedAccessoryIds, accessoryId],
                };
              }, "ConfigCard");
            }}
            onOpenCalculator={() => {
              onMirrorToLegacyChat?.({ userText: "What would the monthly EMI be for 36 months?" });
              handleTransition("CalculatorCard");
            }}
            onOpenBooking={() => {
              onMirrorToLegacyChat?.({ userText: "Book a test ride this Saturday in Mumbai" });
              handleTransition("BookingCard");
            }}
            onOpenComparison={() => handleTransition("ComparisonCard")}
          />
        )}

        {agentResponse.component === "CalculatorCard" && (
          <CalculatorCard
            data={agentResponse.props as unknown as CalculatorCardProps}
            theme={theme}
            onChangeDownPayment={(pct) => {
              updateLocalStage(
                (prev) => ({ ...prev, downPaymentPct: pct, downPaymentInr: null }),
                "CalculatorCard"
              );
            }}
            onChangeTenure={(months) => {
              updateLocalStage(
                (prev) => ({ ...prev, tenureMonths: months }),
                "CalculatorCard"
              );
            }}
            onOpenBooking={() => {
              onMirrorToLegacyChat?.({ userText: "Book a test ride this Saturday in Mumbai" });
              handleTransition("BookingCard");
            }}
            onBackToConfig={() => handleTransition("ConfigCard")}
          />
        )}

        {agentResponse.component === "BookingCard" && (
          <BookingCard
            data={agentResponse.props as unknown as BookingCardProps}
            financeSummary={bookingFinanceSummary}
            onSelectDealer={(dealerId) => {
              updateLocalStage(
                (prev) => ({
                  ...prev,
                  selectedDealerId: dealerId,
                  selectedSlot: null,
                }),
                "BookingCard"
              );
            }}
            onSelectDay={(day) => {
              updateLocalStage(
                (prev) => ({
                  ...prev,
                  selectedDay: day,
                  selectedSlot: null,
                }),
                "BookingCard"
              );
            }}
            onSelectSlot={(slot) => {
              updateLocalStage(
                (prev) => ({ ...prev, selectedSlot: slot }),
                "BookingCard"
              );
            }}
            onConfirmBooking={() => {
              onMirrorToLegacyChat?.({ userText: "Confirm my Mumbai test ride slot" });
              handleTransition("HandoffBrief");
            }}
          />
        )}

        {agentResponse.component === "HandoffBrief" && (
          <HandoffBrief
            data={agentResponse.props as unknown as HandoffBriefProps}
            onEditBuild={() => handleTransition("ConfigCard")}
            onChangeSlot={() => handleTransition("BookingCard")}
          />
        )}

        {/* Conversational Cold Arrival Surface */}
        {agentResponse.component === null && isDiscovery && (
          <section
            aria-labelledby="discovery-heading"
            className={`relative flex min-h-0 flex-1 flex-col overflow-hidden border border-[#292929] bg-[#0b0b0c] ${
              fullGarage
                ? "min-h-0 p-4 pb-5 sm:p-6 sm:pb-6"
                : embedded
                  ? "p-5 pb-14"
                  : "p-6 pb-20 sm:p-8 sm:pb-20"
            }`}
          >
            <ArrivalBikeCarousel catalogue={catalogue} className="z-0" interactiveDots />
            <div
              className={`relative z-10 flex min-h-0 flex-1 flex-col ${
                fullGarage ? "justify-between gap-4" : ""
              }`}
            >
            <div
              className={`flex flex-wrap items-start justify-between gap-3 sm:gap-4 ${
                fullGarage
                  ? "border-b border-[#353535]/70 pb-3"
                  : "mb-4 border-b border-[#353535]/70 pb-5"
              }`}
            >
              <div className="min-w-0 max-w-3xl flex-1">
                <p className="re-eyebrow">
                  {String(agentResponse.props.subtitle || "Mumbai Showroom")}
                </p>
                <h2
                  id="discovery-heading"
                  className={`mt-1.5 font-display font-semibold leading-[1.05] tracking-tight text-[#f3f3f0] ${
                    fullGarage
                      ? "text-2xl sm:text-3xl xl:text-[2.35rem]"
                      : embedded
                        ? "text-2xl"
                        : "text-3xl sm:text-4xl"
                  }`}
                >
                  {String(agentResponse.props.title || "Built For How You Ride")}
                </h2>
                {fullGarage && agentResponse.assistantMessage && (
                  <p className="mt-2 line-clamp-2 max-w-4xl text-[13px] leading-relaxed text-[#b8b8bc]">
                    {agentResponse.assistantMessage.replace(/\*\*/g, "")}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => handleTransition("ComparisonCard")}
                className="re-cta re-cta-ghost shrink-0 cursor-pointer"
              >
                <span>{theme.copy.compareCta}</span>
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            {cohortPreset && (cohortPreset.noticeText || cohortPreset.quickActions.length > 0) && (
              <div
                data-testid="cohort-arrival-banner"
                className={`mb-3 space-y-2 border px-3.5 py-2.5 text-xs ${
                  cohortPreset.badgeTone === "amber"
                    ? "border-amber-500/40 bg-amber-950/35 text-amber-200"
                    : cohortPreset.badgeTone === "emerald"
                      ? "border-emerald-500/40 bg-emerald-950/35 text-emerald-200"
                      : "border-[#c2aa67]/50 bg-[#1a1710]/90 text-[#e6c767]"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>{cohortPreset.noticeText}</span>
                  {cohortPreset.id === "signed_in_dpdp" && onOpenConsentModal && (
                    <button
                      type="button"
                      onClick={onOpenConsentModal}
                      className="shrink-0 cursor-pointer border border-current/40 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider hover:bg-white/10"
                    >
                      {cohortPreset.privacyPolicy.dpdpConsentActive
                        ? "Manage Consent"
                        : "Re-enable Consent"}
                    </button>
                  )}
                </div>

                {cohortPreset.quickActions.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {cohortPreset.quickActions.map((quickAction) => (
                      <button
                        key={quickAction.label}
                        type="button"
                        disabled={isSending}
                        onClick={() => handleCohortQuickAction(quickAction)}
                        className="inline-flex cursor-pointer items-center gap-1.5 border border-current/50 bg-black/50 px-3 py-1.5 text-[11px] font-semibold text-[#f3f3f0] transition hover:bg-black/80 disabled:opacity-50"
                      >
                        <span>{quickAction.label}</span>
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <p
              className={`text-[11px] font-medium uppercase tracking-[0.18em] text-[#a8a8a8] ${
                fullGarage ? "shrink-0" : "mt-6 mb-4"
              }`}
            >
              {String(agentResponse.props.promptLabel || theme.copy.emptyPromptHint)}
            </p>

            <div
              className={`grid min-h-0 flex-1 gap-3 sm:gap-3.5 ${
                fullGarage
                  ? "grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 xl:content-end"
                  : "grid-cols-1 sm:grid-cols-2"
              }`}
            >
              {agentResponse.suggestedActions.map((option) => (
                <button
                  key={option}
                  type="button"
                  disabled={isSending}
                  onClick={() => handleChipClick(option)}
                  className="group flex items-center justify-between border border-[#353535] bg-[#171717]/90 px-5 py-4 text-left backdrop-blur-[2px] transition-colors hover:border-[#c2aa67] hover:bg-[#1a1812] disabled:opacity-50 cursor-pointer"
                >
                  <span className="font-sans text-sm text-[#f3f3f0] group-hover:text-[#c2aa67]">
                    {option}
                  </span>
                  <ArrowRight className="h-4 w-4 shrink-0 text-[#737373] group-hover:text-[#c2aa67]" aria-hidden="true" />
                </button>
              ))}
            </div>
            </div>
          </section>
        )}

        {/* Graceful off-script / out-of-catalogue surface */}
        {agentResponse.component === null && !isDiscovery && (
          <section
            aria-label="Catalogue scope notice"
            className="border border-[#292929] bg-[#171717] p-6 sm:p-8 space-y-4"
          >
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-[#c2aa67]">
              <Shield className="h-4 w-4" aria-hidden="true" />
              <span>Outside Showroom Lineup</span>
            </div>
            <ShowroomCopy text={agentResponse.assistantMessage} compact={embedded} />
            <div className="flex flex-wrap gap-2 pt-2">
              <button
                type="button"
                onClick={() => handleTransition("ComparisonCard")}
                className="bg-[#d52820] px-4 py-2.5 text-xs font-bold uppercase tracking-widest text-white hover:bg-[#b9221b] transition-colors cursor-pointer"
              >
                {theme.copy.compareCta}
              </button>
              <button
                type="button"
                onClick={() => handleTransition("ConfigCard")}
                className="border border-[#3f3f46] px-4 py-2.5 text-xs font-bold uppercase tracking-widest text-[#f5f5f5] hover:border-[#c2aa67] hover:text-[#c2aa67] transition-colors cursor-pointer"
              >
                {theme.copy.configureCta}
              </button>
              <button
                type="button"
                onClick={() => handleTransition("BookingCard")}
                className="border border-[#3f3f46] px-4 py-2.5 text-xs font-bold uppercase tracking-widest text-[#f5f5f5] hover:border-[#c2aa67] hover:text-[#c2aa67] transition-colors cursor-pointer"
              >
                {theme.copy.bookCta}
              </button>
            </div>
          </section>
        )}
      </main>

      {!hideInternalDock && (
        <div className="px-4 pb-3 sm:px-6">
          <IntentDock
            chips={isDiscovery ? [] : dockChips}
            promptInput={promptInput}
            placeholder={theme.copy.composerPlaceholder}
            isSending={isSending}
            onPromptChange={setPromptInput}
            onSubmit={handlePromptSubmit}
            onChipClick={handleChipClick}
          />
        </div>
      )}

      {/* Hidden Technical Mode Drawer (Shift + J) */}
      <TechDrawer
        open={techDrawerOpen}
        onClose={() => setTechDrawerOpen(false)}
        specPayload={techPayload}
      />
    </div>
  );
}
