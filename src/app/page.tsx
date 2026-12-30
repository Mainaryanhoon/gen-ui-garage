import { Suspense } from "react";
import { GarageLoader } from "@/components/garage/GarageLoader";
import { SplitComparisonShell } from "@/components/garage/SplitComparisonShell";
import { runGarageTurn } from "@/lib/agent/garageAgent";
import { UserCohortIdSchema } from "@/lib/garage/cohorts";
import {
  createColdRiderContext,
  createInitialSessionState,
  createNeutralInitialSessionState,
  getCatalogue,
  getTheme,
} from "@/lib/catalogue/reCatalogue";
import { RiderContext, RiderContextSchema } from "@/lib/schemas/garage";

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function hasExplicitHandoff(rawParams: Record<string, string | string[] | undefined>): boolean {
  const keys = ["persona", "handoff", "rider", "budget", "destination", "style", "month", "height", "pillion"];
  return keys.some((k) => {
    const val = rawParams[k];
    return Array.isArray(val) ? val.length > 0 : Boolean(val);
  });
}

function isPriyaPersonaHandoff(
  rawParams: Record<string, string | string[] | undefined>
): boolean {
  const persona = rawParams.persona;
  const val = Array.isArray(persona) ? persona[0] : persona;
  return val?.toLowerCase() === "priya";
}

function parseArrivalRider(
  rawParams: Record<string, string | string[] | undefined>,
  defaultPreset: ReturnType<typeof getCatalogue>["demoPreset"],
  catalogue: ReturnType<typeof getCatalogue>
): RiderContext {
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

  if (isPriyaPersonaHandoff(rawParams)) {
    return {
      riderName: defaultPreset.riderName,
      city: "Mumbai",
      style: defaultPreset.style,
      budgetOnRoadInr: defaultPreset.budgetOnRoadInr,
      destination: defaultPreset.destination,
      travelMonth: defaultPreset.travelMonth,
      riderHeight: defaultPreset.riderHeight,
      pillion: defaultPreset.pillion,
    };
  }

  const handoffRaw = first(rawParams.handoff);
  if (handoffRaw) {
    try {
      const parsedJson = JSON.parse(handoffRaw);
      const validated = RiderContextSchema.safeParse(parsedJson);
      if (validated.success) {
        return { ...validated.data, city: "Mumbai" };
      }
    } catch {}
  }

  const budgetStr = first(rawParams.budget);
  const parsedBudget = budgetStr ? Number.parseInt(budgetStr.replace(/[^\d]/g, ""), 10) : NaN;

  const base = createColdRiderContext(catalogue);
  return {
    riderName: first(rawParams.rider) || base.riderName,
    city: "Mumbai",
    style: first(rawParams.style) || base.style,
    budgetOnRoadInr:
      Number.isFinite(parsedBudget) && parsedBudget > 0 ? parsedBudget : base.budgetOnRoadInr,
    destination: first(rawParams.destination) || base.destination,
    travelMonth: first(rawParams.month) || base.travelMonth,
    riderHeight: first(rawParams.height) || base.riderHeight,
    pillion: first(rawParams.pillion) || base.pillion,
  };
}

async function GaragePageContent({
  searchParams,
}: Pick<PageProps<"/">, "searchParams">) {
  const resolved = await searchParams;
  const skinParam = Array.isArray(resolved.skin) ? resolved.skin[0] : resolved.skin;
  const skinId = skinParam || "re";

  const catalogue = getCatalogue(skinId);
  const theme = getTheme(skinId);
  const viewParam = Array.isArray(resolved.view) ? resolved.view[0] : resolved.view;
  const initialView = viewParam === "garage" ? "garage" : "split";
  const parsedCohort = UserCohortIdSchema.safeParse(firstParam(resolved.cohort));
  const initialCohort = parsedCohort.success ? parsedCohort.data : "new_visitor";
  const initialDpdpConsentActive = firstParam(resolved.dpdpConsent) !== "false";
  const isHandoff = hasExplicitHandoff(resolved);
  const isPriyaHandoff = isPriyaPersonaHandoff(resolved);

  const rider = isHandoff
    ? parseArrivalRider(resolved, catalogue.demoPreset, catalogue)
    : createColdRiderContext(catalogue);
  const initialState = isPriyaHandoff
    ? createInitialSessionState(catalogue, 0)
    : createNeutralInitialSessionState(catalogue, isHandoff ? 0 : 1);

  const arrivalTurn = await runGarageTurn({
    sessionId: isHandoff ? "arrival-handoff" : "cold-arrival",
    skinId,
    message: isHandoff ? `Arrival handoff for ${rider.riderName}` : "Cold arrival",
    action: isHandoff ? "arrival" : "cold_arrival",
    rider,
    state: initialState,
  });

  return (
    <SplitComparisonShell
      catalogue={catalogue}
      theme={theme}
      initialRider={arrivalTurn.nextRider}
      initialState={arrivalTurn.nextState}
      initialResponse={arrivalTurn.response}
      initialView={initialView}
      initialCohort={initialCohort}
      initialDpdpConsentActive={initialDpdpConsentActive}
    />
  );
}

export default function HomePage({ searchParams }: PageProps<"/">) {
  return (
    <Suspense
      fallback={<GarageLoader fullscreen label="Starting The Garage..." />}
    >
      <GaragePageContent searchParams={searchParams} />
    </Suspense>
  );
}
