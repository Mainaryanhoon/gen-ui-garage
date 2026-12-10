import { Suspense } from "react";
import { SplitComparisonShell } from "@/components/garage/SplitComparisonShell";
import { runGarageTurn } from "@/lib/agent/garageAgent";
import {
  createColdRiderContext,
  createInitialSessionState,
  getCatalogue,
  getTheme,
} from "@/lib/catalogue/reCatalogue";
import { RiderContext, RiderContextSchema } from "@/lib/schemas/garage";

function hasExplicitHandoff(rawParams: Record<string, string | string[] | undefined>): boolean {
  const keys = ["persona", "handoff", "rider", "budget", "destination", "style", "month", "height", "pillion"];
  return keys.some((k) => {
    const val = rawParams[k];
    return Array.isArray(val) ? val.length > 0 : Boolean(val);
  });
}

function parseArrivalRider(
  rawParams: Record<string, string | string[] | undefined>,
  defaultPreset: ReturnType<typeof getCatalogue>["demoPreset"]
): RiderContext {
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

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

  return {
    riderName: first(rawParams.rider) || defaultPreset.riderName,
    city: "Mumbai",
    style: first(rawParams.style) || defaultPreset.style,
    budgetOnRoadInr: Number.isFinite(parsedBudget) && parsedBudget > 0 ? parsedBudget : defaultPreset.budgetOnRoadInr,
    destination: first(rawParams.destination) || defaultPreset.destination,
    travelMonth: first(rawParams.month) || defaultPreset.travelMonth,
    riderHeight: first(rawParams.height) || defaultPreset.riderHeight,
    pillion: first(rawParams.pillion) || defaultPreset.pillion,
  };
}

async function GarageLoader({
  searchParams,
}: Pick<PageProps<"/">, "searchParams">) {
  const resolved = await searchParams;
  const skinParam = Array.isArray(resolved.skin) ? resolved.skin[0] : resolved.skin;
  const skinId = skinParam || "re";

  const catalogue = getCatalogue(skinId);
  const theme = getTheme(skinId);
  const viewParam = Array.isArray(resolved.view) ? resolved.view[0] : resolved.view;
  const initialView = viewParam === "garage" ? "garage" : "split";
  const isHandoff = hasExplicitHandoff(resolved);

  const rider = isHandoff
    ? parseArrivalRider(resolved, catalogue.demoPreset)
    : createColdRiderContext(catalogue);
  const initialState = createInitialSessionState(catalogue, isHandoff ? 0 : 1);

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
    />
  );
}

export default function HomePage({ searchParams }: PageProps<"/">) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center bg-[#090909] font-serif text-sm tracking-tight text-[#c2aa67]">
          Preparing The Garage...
        </div>
      }
    >
      <GarageLoader searchParams={searchParams} />
    </Suspense>
  );
}
