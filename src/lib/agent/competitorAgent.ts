import { AgentTool, BaseLlm, GOOGLE_SEARCH, LlmAgent } from "@google/adk";

export function createCompetitorSearchAgent(model: string | BaseLlm) {
  return new LlmAgent({
    name: "competitor_search_agent",
    model,
    description:
      "Isolated web lookup for non-Royal-Enfield competitor motorcycles only. Never used for Royal Enfield prices, Mumbai RTO, accessories, EMI, or dealer slots.",
    instruction: `You only research competitor motorcycles that are NOT in the Mumbai Royal Enfield showroom catalogue (Himalayan 450, Scram 440, Guerrilla 450, Bear 650, Classic 350).

STRICT BOUNDARY:
- Use Google Search solely for competitor specs, positioning, and public list prices of those other brands.
- Never search for, quote, or invent Royal Enfield Mumbai on-road prices, RTO, insurance, handling, accessories, EMI, or test-ride slots.
- Write 2-4 plain sentences a showroom host would say. No vendor, protocol, or tool names.
- After the comparison, invite the rider to continue with a Royal Enfield build from the Mumbai lineup.`,
    tools: [GOOGLE_SEARCH],
  });
}

export function createCompetitorSearchTool(model: string | BaseLlm) {
  return new AgentTool({
    agent: createCompetitorSearchAgent(model),
  });
}

export const COMPETITOR_BRAND_MARKERS = [
  "ktm",
  "triumph",
  "bmw",
  "harley",
  "bajaj",
  "honda",
  "yamaha",
  "tvs",
  "suzuki",
  "kawasaki",
  "duke",
  "adventure 390",
  "390 adventure",
  "scrambler 400",
  "speed 400",
  "xpulse",
  "dominar",
  "ninja",
];

export function isCompetitorCompareQuery(message: string): boolean {
  const lower = message.toLowerCase();
  const mentionsCompetitor = COMPETITOR_BRAND_MARKERS.some((m) => lower.includes(m));
  return mentionsCompetitor;
}
