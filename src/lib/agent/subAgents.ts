import { BaseLlm, LlmAgent } from "@google/adk";
import { createGarageTools } from "@/lib/agent/tools";
import { Catalogue } from "@/lib/schemas/garage";

export function createSpecialistSubAgents(catalogue: Catalogue, model: string | BaseLlm) {
  const [filterBikesTool, configureMiyTool, calculateEmiTool, listDealerSlotsTool] =
    createGarageTools(catalogue);

  const matchmakingAgent = new LlmAgent({
    name: "matchmaking_advisor_agent",
    model,
    description:
      "Specialist for rider discovery, comparing Royal Enfield motorcycles, Mumbai on-road budget questions (e.g. 'under 3 lakhs'), height/seat-reach fit, and route suitability (Spiti, Ladakh, Goa/Konkan, daily Mumbai commute).",
    instruction:
      "Always call filter_bikes_by_intent first. Use recommendedBikeName from the tool as the ONLY #1 TOP FIT — never contradict it. Reply in 2-3 short sentences (max 45 words), no markdown asterisks. Quote Mumbai ON-ROAD prices only.",
    tools: [filterBikesTool],
  });

  const miyStylistAgent = new LlmAgent({
    name: "miy_build_stylist_agent",
    model,
    description:
      "Specialist for configuring any motorcycle in the catalogue: selecting a bike model, changing paint/colourway (e.g. 'make it black', 'stealth black', 'hanle black', 'kaza brown'), and recommending or toggling Genuine Motorcycle Accessories.",
    instruction:
      "Always call configure_miy_build so the active bike, colour variant, and compatible GMA accessories update in place. State the exact colourway, selected accessories, and Mumbai on-road total in 2-3 natural sentences.",
    tools: [configureMiyTool],
  });

  const financeAdvisorAgent = new LlmAgent({
    name: "emi_finance_advisor_agent",
    model,
    description:
      "Specialist for monthly EMI calculations, down-payment adjustments, and loan tenure comparisons (12-60 months) on the configured Mumbai on-road build.",
    instruction:
      "Always call calculate_emi_plan and quote the exact grounded monthly EMI, down payment, tenure, and 9.5% APR in 1-2 clear sentences.",
    tools: [calculateEmiTool],
  });

  const showroomConciergeAgent = new LlmAgent({
    name: "showroom_concierge_agent",
    model,
    description:
      "Specialist for booking weekend test rides in Mumbai (Andheri, Bandra, Lower Parel, Powai) and generating the Showroom Preparation Brief.",
    instruction:
      "Always call list_dealer_slots. Only set confirmBooking=true when the user explicitly confirms a slot/dealer or asks for the dealer brief.",
    tools: [listDealerSlotsTool],
  });

  return [matchmakingAgent, miyStylistAgent, financeAdvisorAgent, showroomConciergeAgent];
}
