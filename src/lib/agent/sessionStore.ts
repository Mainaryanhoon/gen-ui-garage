import { Gemini, InMemoryRunner, LlmAgent } from "@google/adk";
import { createCompetitorSearchTool } from "@/lib/agent/competitorAgent";
import { createGarageTools } from "@/lib/agent/tools";
import { createSpecialistSubAgents } from "@/lib/agent/subAgents";
import { Catalogue } from "@/lib/schemas/garage";

// Ensure ADK sees GOOGLE_API_KEY even when GEMINI_API_KEY is set in .env.local
if (!process.env.GOOGLE_API_KEY && process.env.GEMINI_API_KEY) {
  process.env.GOOGLE_API_KEY = process.env.GEMINI_API_KEY;
}

export const ADK_APP_NAME = "re_garage_mumbai";

const globalForAdk = globalThis as unknown as {
  garageRunners?: Map<string, InMemoryRunner>;
};

function getRunnerCache(): Map<string, InMemoryRunner> {
  if (!globalForAdk.garageRunners) {
    globalForAdk.garageRunners = new Map<string, InMemoryRunner>();
  }
  return globalForAdk.garageRunners;
}

export function hasLiveModelCredentials(): boolean {
  const hasVertex = Boolean(
    process.env.GOOGLE_CLOUD_PROJECT && process.env.GOOGLE_APPLICATION_CREDENTIALS
  );
  const hasApiKey = Boolean(
    process.env.GOOGLE_API_KEY ||
      process.env.GEMINI_API_KEY ||
      process.env.GOOGLE_GENAI_API_KEY
  );
  return hasVertex || hasApiKey;
}

export function getOrCreateGarageRunner(catalogue: Catalogue): InMemoryRunner {
  const cache = getRunnerCache();
  const existing = cache.get(catalogue.skinId);
  if (existing) {
    return existing;
  }

  const useVertex = Boolean(
    process.env.GOOGLE_CLOUD_PROJECT && process.env.GOOGLE_APPLICATION_CREDENTIALS
  );
  const model = useVertex
    ? new Gemini({
        model: process.env.GEMINI_MODEL || "gemini-2.5-flash",
        vertexai: true,
        project: process.env.GOOGLE_CLOUD_PROJECT,
        location: process.env.GOOGLE_CLOUD_LOCATION || "asia-south1",
      })
    : new Gemini({
        model: process.env.GEMINI_MODEL || "gemini-2.5-flash",
        apiKey:
          process.env.GOOGLE_API_KEY ||
          process.env.GEMINI_API_KEY ||
          process.env.GOOGLE_GENAI_API_KEY,
      });

  const subAgents = createSpecialistSubAgents(catalogue, model);
  const competitorSearchTool = createCompetitorSearchTool(model);
  const garageTools = createGarageTools(catalogue);

  const rootAgent = new LlmAgent({
    name: "garage_root_orchestrator",
    model,
    description: "Root concierge for Royal Enfield The Garage (Mumbai).",
    instruction: `You are the Root Concierge for Royal Enfield's The Garage in Mumbai.
Loaded Mumbai showroom models ONLY: Himalayan 450, Scram 440, Guerrilla 450, Bear 650, Classic 350.

STRICT RULES:
1. For competitor / other-brand motorcycle comparisons (KTM, Triumph, Honda, BMW, etc.), call the competitor_search_agent tool. Never use web search for Royal Enfield prices, Mumbai RTO, accessories, EMI, or dealer slots — those stay on catalogue tools. After search, answer in plain text and invite continuing with a Royal Enfield build. Do not invent a non-RE catalogue card.
2. If the user asks helmets/apparel, rentals/tours, service/RSA, EVs, or unloaded RE models (Interceptor/Hunter/Meteor/Bullet), DO NOT use specialists: answer honestly in plain text and offer valid next actions.
3. If the user greets you casually without enough detail yet, reply warmly and invite route, budget, or preferred model.
4. Recommendations / budget / height / route fit -> call filter_bikes_by_intent (syncs #1 bike to session). You may also delegate to matchmaking_advisor_agent.
5. Model, colour ('make it black', 'different color'), accessories -> call configure_miy_build (or miy_build_stylist_agent).
6. EMI / tenure / down payment -> call calculate_emi_plan and set activeComponent to CalculatorCard (stage 3 EMI), even if configure_miy_build ran in the same turn. If bikeLockedByUser is true, keep the locked selectedBikeId — never pass a different bikeId unless the user names another catalogue motorcycle.
7. Mumbai test ride / dealer brief -> call list_dealer_slots.
8. Grounded spec or price Q&A on our 5 bikes -> call get_bike_specs_and_qa.
9. Compound turns: call every tool needed in ONE turn when the user bundles intents (e.g. configure + 36m EMI).
10. Never mention tools, agents, or JSON. Reply in 2-3 short plain sentences with no markdown asterisks. All numbers from tool output only.`,
    tools: [competitorSearchTool, ...garageTools],
    subAgents,
  });

  const runner = new InMemoryRunner({
    agent: rootAgent,
    appName: ADK_APP_NAME,
  });

  cache.set(catalogue.skinId, runner);
  return runner;
}

export async function ensureAdkSession(
  runner: InMemoryRunner,
  userId: string,
  sessionId: string,
  initialState: Record<string, unknown>
) {
  const existing = await runner.sessionService.getSession({
    appName: ADK_APP_NAME,
    userId,
    sessionId,
  });
  if (existing) {
    Object.assign(existing.state as Record<string, unknown>, initialState, {
      turnTools: [],
      secondaryComponent: null,
    });
    return existing;
  }
  return await runner.sessionService.createSession({
    appName: ADK_APP_NAME,
    userId,
    sessionId,
    state: initialState,
  });
}
