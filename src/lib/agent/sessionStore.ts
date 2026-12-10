import { Gemini, InMemoryRunner, LlmAgent } from "@google/adk";
import { createCompetitorSearchTool } from "@/lib/agent/competitorAgent";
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

  const rootAgent = new LlmAgent({
    name: "garage_root_orchestrator",
    model,
    description: "Root concierge for Royal Enfield The Garage (Mumbai).",
    instruction: `You are the Root Concierge for Royal Enfield's The Garage in Mumbai.
Loaded Mumbai showroom models ONLY: Himalayan 450, Scram 440, Guerrilla 450, Bear 650, Classic 350.

STRICT RULES:
1. For competitor / other-brand motorcycle comparisons (KTM, Triumph, Honda, BMW, etc.), call the competitor_search_agent tool. Never use web search for Royal Enfield prices, Mumbai RTO, accessories, EMI, or dealer slots — those stay on catalogue tools via specialists. After search, answer in plain text and invite continuing with a Royal Enfield build. Do not invent a non-RE catalogue card.
2. If the user asks helmets/apparel, rentals/tours, service/RSA, EVs, or unloaded RE models (Interceptor/Hunter/Meteor/Bullet), DO NOT transfer to a specialist: answer honestly in plain text and offer valid next actions.
3. If the user greets you casually without enough detail yet, reply warmly like a knowledgeable Royal Enfield host and invite their route, budget, or preferred model.
4. For bike recommendations, Royal Enfield comparisons, or budget fit (e.g. 'under 3 lakhs') -> delegate to matchmaking_advisor_agent.
5. For selecting a model, changing colour ('make it black', 'white', 'kaza brown', etc.), or accessory suggestions/changes -> delegate to miy_build_stylist_agent.
6. For EMI, loan tenure, or down payment -> delegate to emi_finance_advisor_agent.
7. For Mumbai test ride slots or showroom brief -> delegate to showroom_concierge_agent.
8. Compound requests (configure + EMI + weekend slot) may use more than one specialist; keep the primary surface on the first build intent.
9. Never mention internal agent names, tools, schemas, or frameworks on screen. Keep your final reply to 2-3 short sentences (max ~45 words) with no markdown asterisks.`,
    tools: [competitorSearchTool],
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
    return existing;
  }
  return await runner.sessionService.createSession({
    appName: ADK_APP_NAME,
    userId,
    sessionId,
    state: initialState,
  });
}
