import { NextResponse } from "next/server";
import { z } from "zod";
import { runGarageTurn } from "@/lib/agent/garageAgent";
import {
  createColdRiderContext,
  createNeutralInitialSessionState,
  getCatalogue,
} from "@/lib/catalogue/reCatalogue";
import { ClientMemorySchema } from "@/lib/garage/clientMemory";
import { CohortPrivacyPolicySchema } from "@/lib/garage/cohorts";
import { GarageSessionStateSchema, RiderContextSchema } from "@/lib/schemas/garage";

const ConversationTurnSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string(),
});

const RequestBodySchema = z.object({
  sessionId: z.string().default("demo-session"),
  skinId: z.string().default("re"),
  message: z.string().default(""),
  action: z
    .enum(["cold_arrival", "arrival", "prompt", "stage_transition", "reset"])
    .default("prompt"),
  targetComponent: z
    .enum(["ComparisonCard", "ConfigCard", "CalculatorCard", "BookingCard", "HandoffBrief"])
    .optional(),
  rider: RiderContextSchema.optional(),
  state: GarageSessionStateSchema.optional(),
  /** Recent conversation turns (newest last). Capped to last 6 server-side. */
  history: z.array(ConversationTurnSchema).optional(),
  clientMemory: ClientMemorySchema.optional(),
  privacyPolicy: CohortPrivacyPolicySchema.optional(),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = RequestBodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request payload", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const message = parsed.data.message.trim();
    if (parsed.data.action === "prompt" && !message) {
      return NextResponse.json(
        { error: "Please enter a riding question or model." },
        { status: 400 }
      );
    }

    const catalogue = getCatalogue(parsed.data.skinId);
    const rider = parsed.data.rider
      ? { ...createColdRiderContext(catalogue), ...parsed.data.rider }
      : createColdRiderContext(catalogue);
    const state = parsed.data.state ?? createNeutralInitialSessionState(catalogue);

    const result = await runGarageTurn({
      sessionId: parsed.data.sessionId,
      skinId: parsed.data.skinId,
      message,
      action: parsed.data.action,
      targetComponent: parsed.data.targetComponent,
      rider,
      state,
      clientMemory: parsed.data.clientMemory,
      privacyPolicy: parsed.data.privacyPolicy,
    });

    return NextResponse.json(result);
  } catch (err) {
    console.error("[POST /api/garage] error:", err);
    return NextResponse.json(
      { error: "Unable to process garage request" },
      { status: 500 }
    );
  }
}
