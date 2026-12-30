"use client";

import { FormEvent, useCallback, useMemo, useRef, useState } from "react";
import { Code2, ShieldAlert, ShieldCheck, UserCheck } from "lucide-react";
import { computeOnRoadBreakdown } from "@/lib/catalogue/builders";
import { BrandMark } from "@/components/garage/BrandMark";
import { CohortConsentModal } from "@/components/garage/CohortConsentModal";
import { GarageStage } from "@/components/garage/GarageStage";
import { IntentDock } from "@/components/garage/IntentDock";
import { StaticBrochureChatbot } from "@/components/garage/StaticBrochureChatbot";
import {
  COHORT_OPTIONS,
  getCohortPreset,
  UserCohortIdSchema,
  type UserCohortId,
} from "@/lib/garage/cohorts";
import { safeUuid } from "@/lib/garage/safeId";
import { clearAllGarageSnapshots } from "@/lib/garage/sessionStorage";
import {
  AgentResponse,
  Catalogue,
  ComponentName,
  GarageSessionState,
  RiderContext,
  ThemeConfig,
} from "@/lib/schemas/garage";
import { journeyStepFromComponent } from "@/lib/garage/stageGuards";

const STEP_PROMPTS: Record<1 | 2 | 3 | 4, string> = {
  1: "I want a bike under 3 lakhs for Mumbai daily + weekend rides",
  2: "Can I configure Himalayan 450 with a low seat and panniers?",
  3: "What would the monthly EMI be for 36 months?",
  4: "Book a test ride this Saturday in Mumbai",
};

const SHARED_CHIPS: Array<{ label: string; prompt: string }> = [
  {
    label: "6ft weekend rider",
    prompt:
      "im a 6 feet guy who is planning to buy a bike which looks very cool and perfect for weekend rides what will you suggest",
  },
  {
    label: "Under ₹3L",
    prompt: "I want to buy a bike under 3 lakhs suggest me a good bike",
  },
  {
    label: "Himalayan Spiti",
    prompt: "Adventure bike for Spiti in June, 5'3\", occasional pillion, under ₹4.25L on-road",
  },
  {
    label: "Off-script",
    prompt: "Do you sell riding helmets?",
  },
];

interface Props {
  catalogue: Catalogue;
  theme: ThemeConfig;
  initialRider: RiderContext;
  initialState: GarageSessionState;
  initialResponse: AgentResponse;
  initialView?: "split" | "garage";
  initialCohort?: UserCohortId;
  initialDpdpConsentActive?: boolean;
}

export function SplitComparisonShell({
  catalogue,
  theme,
  initialRider,
  initialState,
  initialResponse,
  initialView = "split",
  initialCohort = "new_visitor",
  initialDpdpConsentActive = true,
}: Props) {
  const [view, setView] = useState<"split" | "garage">(initialView);
  const [cohort, setCohort] = useState<UserCohortId>(initialCohort);
  const [dpdpConsentActive, setDpdpConsentActive] = useState(initialDpdpConsentActive);
  const [cohortNonce, setCohortNonce] = useState(initialCohort === "new_visitor" ? 0 : 1);
  const [consentModalOpen, setConsentModalOpen] = useState(false);
  const [stepTrigger, setStepTrigger] = useState<{ step: 1 | 2 | 3 | 4; nonce: number } | null>(
    null
  );
  const [promptTrigger, setPromptTrigger] = useState<{ id: string; text: string } | null>(null);
  const [mirroredMessage, setMirroredMessage] = useState<{ id: string; text: string } | null>(null);
  const [resetNonce, setResetNonce] = useState(0);
  const [hasInteracted, setHasInteracted] = useState(false);
  const [promptInput, setPromptInput] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [garageBusy, setGarageBusy] = useState(false);
  const [pricingCity, setPricingCity] = useState(initialRider.city);
  const [garageBuildContext, setGarageBuildContext] = useState<{
    selectedBikeId?: string;
    selectedVariantId?: string;
  }>({});
  const [garageComponent, setGarageComponent] = useState<ComponentName | null>(
    initialResponse.component
  );
  const [garageStageKind, setGarageStageKind] = useState<string | undefined>(
    typeof initialResponse.props?.stageKind === "string"
      ? initialResponse.props.stageKind
      : undefined
  );
  const seq = useRef(0);

  const cohortPreset = useMemo(
    () => getCohortPreset(cohort, catalogue, dpdpConsentActive),
    [catalogue, cohort, dpdpConsentActive]
  );

  const activeJourneyStep = journeyStepFromComponent(garageComponent, garageStageKind);

  const brochureShowcase = useMemo(() => {
    const pickIds = ["himalayan-450", "classic-350", "guerrilla-450"];
    return pickIds
      .map((id) => catalogue.bikes.find((b) => b.id === id))
      .filter((b): b is Catalogue["bikes"][number] => Boolean(b))
      .map((bike) => {
        const minVar = [...bike.variants].sort((a, b) => a.ex_showroom_inr - b.ex_showroom_inr)[0];
        const onRoad = computeOnRoadBreakdown(
          catalogue,
          minVar.ex_showroom_inr,
          0,
          pricingCity
        );
        return {
          id: bike.id,
          name: bike.name,
          category: bike.category,
          heroImageUrl: bike.hero_image_url,
          startingOnRoadInr: onRoad.totalOnRoadInr,
          startingExShowroomInr: minVar.ex_showroom_inr,
        };
      });
  }, [catalogue, pricingCity]);

  const brochureHeroUrl =
    catalogue.bikes.find((b) => b.id === "himalayan-450")?.hero_image_url ??
    catalogue.bikes[0]?.hero_image_url;

  const handleMirror = useCallback((payload: { userText: string }) => {
    const text = payload.userText.trim();
    if (!text) return;
    seq.current += 1;
    setMirroredMessage({ id: `${seq.current}-${safeUuid()}`, text });
  }, []);

  function setViewMode(next: "split" | "garage") {
    setView(next);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("view", next);
      window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
    }
  }

  function syncCohortUrl(nextCohort: UserCohortId, nextConsent: boolean) {
    const url = new URL(window.location.href);
    if (nextCohort === "new_visitor") {
      url.searchParams.delete("cohort");
      url.searchParams.delete("dpdpConsent");
    } else {
      url.searchParams.set("cohort", nextCohort);
      if (nextCohort === "signed_in_dpdp") {
        url.searchParams.set("dpdpConsent", String(nextConsent));
      } else {
        url.searchParams.delete("dpdpConsent");
      }
    }
    window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
  }

  function resetShellForCohortChange() {
    setHasInteracted(false);
    setMirroredMessage(null);
    setStepTrigger(null);
    setPromptTrigger(null);
    setPromptInput("");
    setCohortNonce((nonce) => nonce + 1);
    setGarageComponent(null);
    setGarageStageKind("discovery");
  }

  function handleCohortSwitch(nextCohort: UserCohortId) {
    const nextConsent = nextCohort === "signed_in_dpdp" ? true : dpdpConsentActive;
    setCohort(nextCohort);
    if (nextCohort === "signed_in_dpdp") setDpdpConsentActive(nextConsent);
    syncCohortUrl(nextCohort, nextConsent);
    resetShellForCohortChange();
  }

  function handleToggleDpdpConsent(nextActive: boolean) {
    setDpdpConsentActive(nextActive);
    syncCohortUrl(cohort, nextActive);
    if (!nextActive) clearAllGarageSnapshots();
    resetShellForCohortChange();
  }

  function dispatchSharedPrompt(text: string) {
    const trimmed = text.trim();
    if (!trimmed) return;
    setHasInteracted(true);
    setIsSubmitting(true);
    try {
      handleMirror({ userText: trimmed });
      setPromptTrigger({ id: safeUuid(), text: trimmed });
      setPromptInput("");
    } finally {
      setIsSubmitting(false);
    }
  }

  function runStep(step: 1 | 2 | 3 | 4) {
    setHasInteracted(true);
    seq.current += 1;
    setStepTrigger({ step, nonce: seq.current });
    handleMirror({ userText: STEP_PROMPTS[step] });
  }

  function resetDemo() {
    clearAllGarageSnapshots();
    setHasInteracted(false);
    setMirroredMessage(null);
    setStepTrigger(null);
    setPromptTrigger(null);
    setPromptInput("");
    setResetNonce((n) => n + 1);
    setGarageComponent(initialResponse.component);
    setGarageStageKind(
      typeof initialResponse.props?.stageKind === "string"
        ? initialResponse.props.stageKind
        : undefined
    );
  }

  function handleBarSubmit(e: FormEvent) {
    e.preventDefault();
    dispatchSharedPrompt(promptInput);
  }

  function handleChip(label: string) {
    const chip = SHARED_CHIPS.find((c) => c.label === label);
    dispatchSharedPrompt(chip?.prompt ?? label);
  }

  function openTechDrawer() {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "J", shiftKey: true, bubbles: true }));
  }

  const split = view === "split";

  const badgeStyles =
    cohortPreset.badgeTone === "amber"
      ? "border-amber-500/45 bg-amber-950/40 text-amber-300"
      : cohortPreset.badgeTone === "emerald"
        ? "border-emerald-500/45 bg-emerald-950/40 text-emerald-300"
        : cohortPreset.badgeTone === "gold"
          ? "border-[#c2aa67]/60 bg-[#2a2518] text-[#e6c767] hover:border-[#e6c767]"
          : "border-[#353535] bg-[#171717] text-[#a3a3a3]";

  const cohortBadgeElement =
    cohort === "signed_in_dpdp" ? (
      <button
        type="button"
        data-testid="cohort-status-badge"
        onClick={() => setConsentModalOpen(true)}
        className={`inline-flex cursor-pointer items-center gap-1.5 border px-2.5 py-0.5 text-[10px] font-semibold tracking-wide transition ${badgeStyles}`}
      >
        <UserCheck className="h-3 w-3" aria-hidden="true" />
        <span>{cohortPreset.badgeText}</span>
        <span className="ml-0.5 underline decoration-dotted">Manage</span>
      </button>
    ) : (
      <span
        data-testid="cohort-status-badge"
        className={`inline-flex items-center gap-1.5 border px-2.5 py-0.5 text-[10px] font-semibold tracking-wide ${badgeStyles}`}
      >
        {cohortPreset.badgeTone === "amber" ? (
          <ShieldAlert className="h-3 w-3" aria-hidden="true" />
        ) : (
          <ShieldCheck className="h-3 w-3" aria-hidden="true" />
        )}
        <span>{cohortPreset.badgeText}</span>
      </span>
    );

  return (
    <div className="relative flex h-dvh min-h-0 min-w-0 flex-col overflow-hidden bg-[#090909] text-[#f3f3f0]">
      <header className="flex min-h-14 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#292929] bg-[#111111] px-3 py-2 sm:px-[3%]">
        <div className="shrink-0">
          <BrandMark />
        </div>

        <nav aria-label="Synchronized journey" className="hidden min-w-0 flex-1 flex-wrap items-center justify-center gap-1 md:flex">
          {(
            [
              [1, "Arrival"],
              [2, "Make It Mine"],
              [3, "EMI"],
              [4, "Book the Ride"],
            ] as const
          ).map(([step, label]) => {
            const isActive = step === activeJourneyStep;
            return (
              <button
                key={step}
                type="button"
                onClick={() => runStep(step)}
                aria-current={isActive ? "step" : undefined}
                data-testid={`journey-step-${step}`}
                className={`relative border border-transparent px-2.5 py-1 font-serif text-[12px] transition-all cursor-pointer ${
                  isActive
                    ? "text-[#e6c767] drop-shadow-[0_0_8px_rgba(212,175,55,0.45)] after:absolute after:inset-x-1 after:-bottom-1 after:h-[2px] after:rounded-full after:bg-[#d4af37] after:content-['']"
                    : "text-neutral-500 hover:text-neutral-300"
                }`}
              >
                {step}. {label}
              </button>
            );
          })}
        </nav>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center border border-[#353535] bg-[#171717] px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#d4d4d8]">
            <span className="visually-hidden">Demo user cohort</span>
            <select
              data-testid="cohort-switcher"
              value={cohort}
              onChange={(event) => {
                const parsed = UserCohortIdSchema.safeParse(event.target.value);
                if (parsed.success) handleCohortSwitch(parsed.data);
              }}
              className="max-w-[11.5rem] cursor-pointer bg-transparent text-[#f3f3f0] outline-none"
            >
              {COHORT_OPTIONS.map((option) => (
                <option key={option.id} value={option.id} className="bg-[#141414] text-[#f3f3f0]">
                  {option.label}
                </option>
              ))}
            </select>
          </label>

          <div className="flex overflow-hidden border border-[#353535]">
            <button
              type="button"
              aria-pressed={split}
              onClick={() => setViewMode("split")}
              className={`px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] cursor-pointer ${
                split ? "bg-[#c2aa67] text-[#111111]" : "bg-[#171717] text-[#aaa9a5]"
              }`}
            >
              2027 vs 2030
            </button>
            <button
              type="button"
              aria-pressed={!split}
              onClick={() => setViewMode("garage")}
              className={`px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] cursor-pointer ${
                !split ? "bg-[#c2aa67] text-[#111111]" : "bg-[#171717] text-[#aaa9a5]"
              }`}
            >
              Full Garage
            </button>
          </div>
          <button
            type="button"
            onClick={resetDemo}
            aria-label="Reset session"
            className="border border-[#353535] px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-[#aaa9a5] hover:border-[#d52820] hover:text-[#f3f3f0] cursor-pointer"
          >
            Reset
          </button>
          <button
            type="button"
            onClick={openTechDrawer}
            aria-label="Open live spec inspector (Shift + J)"
            title="Tech Mode · ⇧J"
            className="inline-flex items-center gap-1 border border-[#353535] px-2 py-1 font-mono text-[10px] text-[#aaa9a5] hover:border-[#c2aa67] hover:text-[#c2aa67] cursor-pointer"
          >
            <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
            Tech Mode
          </button>
        </div>
      </header>

      <div
        className={`min-h-0 min-w-0 flex-1 ${
          split
            ? "grid h-full grid-cols-1 auto-rows-[minmax(420px,auto)] gap-4 overflow-y-auto overflow-x-hidden p-3 lg:grid-cols-2 lg:grid-rows-1 lg:overflow-hidden"
            : "flex h-full min-h-0 min-w-0 w-full overflow-hidden"
        }`}
      >
        <div className={`min-h-[420px] min-w-0 overflow-hidden lg:h-full lg:min-h-0 ${split ? "" : "hidden"}`}>
          <StaticBrochureChatbot
            skinId={catalogue.skinId}
            city={pricingCity}
            mirroredMessage={mirroredMessage}
            resetNonce={resetNonce}
            showcaseBikes={brochureShowcase}
            heroBackdropUrl={brochureHeroUrl}
            context={{ ...garageBuildContext, city: pricingCity }}
          />
        </div>

        <section
          aria-label="The Garage, 2030"
          className={`flex min-h-[480px] min-w-0 flex-1 flex-col overflow-hidden bg-[#0c0c0c] lg:h-full lg:min-h-0 ${
            split ? "border border-[#3a3528]" : "w-full border-0"
          }`}
        >
          {(split || cohort !== "new_visitor") && (
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#292929] bg-[#111111] px-4 py-1.5">
              <h2 className="font-display text-sm font-semibold tracking-tight text-[#c2aa67]">
                The Garage, 2030
              </h2>
              {cohortBadgeElement}
            </div>
          )}
          <div className="min-h-0 min-w-0 flex-1 overflow-hidden">
            <GarageStage
              catalogue={catalogue}
              theme={theme}
              initialRider={initialRider}
              initialState={initialState}
              initialResponse={initialResponse}
              cohortPreset={cohortPreset}
              cohortNonce={cohortNonce}
              onOpenConsentModal={() => setConsentModalOpen(true)}
              embedded
              fullGarage={!split}
              hideInternalDock
              resetNonce={resetNonce}
              externalStepTrigger={stepTrigger}
              externalPromptTrigger={promptTrigger}
              onMirrorToLegacyChat={handleMirror}
              onUserActivity={() => setHasInteracted(true)}
              onBusyChange={setGarageBusy}
              onRiderChange={(next) => setPricingCity(next.city)}
              onBuildContextChange={setGarageBuildContext}
              onStageSurfaceChange={({ component, stageKind }) => {
                setGarageComponent(component);
                setGarageStageKind(stageKind);
              }}
            />
          </div>
        </section>
      </div>

      <div className="shrink-0 border-t border-[#292929] bg-[#090909] px-3 py-2">
        <IntentDock
          variant="shell"
          chips={hasInteracted ? [] : SHARED_CHIPS.map((c) => c.label)}
          chipsTestId="starter-preset-chips"
          promptInput={promptInput}
          placeholder="Type or speak once — drives both panels"
          isSending={isSubmitting || garageBusy}
          onPromptChange={setPromptInput}
          onSubmit={handleBarSubmit}
          onChipClick={handleChip}
        />
      </div>

      <CohortConsentModal
        open={consentModalOpen}
        onClose={() => setConsentModalOpen(false)}
        dpdpConsentActive={dpdpConsentActive}
        privacyPolicy={cohortPreset.privacyPolicy}
        onToggleDpdpConsent={handleToggleDpdpConsent}
        onClearAllAndReset={resetDemo}
      />
    </div>
  );
}
