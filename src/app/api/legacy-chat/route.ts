import { NextResponse } from "next/server";
import {
  buildAllBikeEmiOptions,
  computeEmi,
  computeOnRoadBreakdown,
  formatInr,
} from "@/lib/catalogue/builders";
import { getCatalogue } from "@/lib/catalogue/reCatalogue";

interface LegacyChatRequest {
  skinId?: string;
  message: string;
  history?: Array<{ role: "user" | "assistant"; text: string }>;
}

interface LegacyChatResponse {
  reply: string;
  linkLabel: string;
}

function parseFinanceIntent(message: string): {
  tenureMonths: number;
  downPaymentInr?: number;
  wantsLineupOptions: boolean;
} {
  const q = message.toLowerCase();
  let tenureMonths = 36;
  if (/\b6\s*(?:m|mo|months?)\b|\bmax of 6\b|\bjust 6\s*months?\b/.test(q)) {
    tenureMonths = 6;
  } else if (/\b36\s*(?:m|mo|months?)\b/.test(q)) {
    tenureMonths = 36;
  } else if (/\b12\s*(?:m|mo|months?)\b/.test(q)) {
    tenureMonths = 12;
  } else if (/\b24\s*(?:m|mo|months?)\b/.test(q)) {
    tenureMonths = 24;
  } else if (/\b48\s*(?:m|mo|months?)\b/.test(q)) {
    tenureMonths = 48;
  } else if (/\b60\s*(?:m|mo|months?)\b/.test(q)) {
    tenureMonths = 60;
  }

  let downPaymentInr: number | undefined;
  const lakhDp = q.match(/(\d+(?:\.\d+)?)\s*(?:l|lac|lakh|lakhs)\b/);
  if (lakhDp && /(down\s*payment|downpayment|\bdown\b|pay)/.test(q)) {
    downPaymentInr = Math.round(Number.parseFloat(lakhDp[1]) * 100000);
  }

  const wantsLineupOptions =
    /(what options|options do i have|which bike)/.test(q) ||
    (downPaymentInr !== undefined && tenureMonths === 6);

  return { tenureMonths, downPaymentInr, wantsLineupOptions };
}

function quoteBike(catalogue: ReturnType<typeof getCatalogue>, bikeId: string) {
  const bike = catalogue.bikes.find((b) => b.id === bikeId) ?? catalogue.bikes[0];
  const variant = bike.variants[0];
  const breakdown = computeOnRoadBreakdown(
    catalogue,
    variant.ex_showroom_inr,
    0,
    catalogue.city
  );
  return { bike, variant, breakdown };
}

function deterministicGroundedReply(skinId: string, message: string): LegacyChatResponse {
  const catalogue = getCatalogue(skinId);
  const q = (message || "").toLowerCase();
  const himalayan = quoteBike(catalogue, "himalayan-450");
  const scram = quoteBike(catalogue, "scram-440");
  const classic = quoteBike(catalogue, "classic-350");

  if (/(helmet|jacket|glove|apparel|riding gear)/.test(q)) {
    return {
      reply:
        "Riding gear and helmets are not listed in this motorcycle catalogue. I can share Mumbai on-road motorcycle details or point you to the models page.",
      linkLabel: "Explore Models Page ↗",
    };
  }

  if (/(rent|rental|tour package|guided tour)/.test(q)) {
    return {
      reply:
        "Rentals and guided tours are not connected here. I can share Mumbai lineup pricing or a test ride request form.",
      linkLabel: "Open Test Ride Lead Form ↗",
    };
  }

  if (/(ktm|triumph|honda|bmw|harley|yamaha|duke)/.test(q)) {
    return {
      reply: `This site covers the Mumbai Royal Enfield lineup. The ${himalayan.bike.name} starts at ₹${himalayan.breakdown.totalOnRoadInr.toLocaleString("en-IN")} on-road with ${himalayan.bike.ground_clearance_mm}mm clearance; compare those models on our website:`,
      linkLabel: "Compare Motorcycles Page ↗",
    };
  }

  if (/(emi|loan|finance|monthly|down payment|downpayment|tenure)/.test(q)) {
    const finance = parseFinanceIntent(message);
    const apr = catalogue.financeRules.defaultInterestRateApr;
    const maxDp = catalogue.financeRules.maxDownPaymentPct;

    if (finance.wantsLineupOptions || finance.downPaymentInr) {
      const rows = buildAllBikeEmiOptions(catalogue, {
        tenureMonths: finance.tenureMonths,
        downPaymentInr: finance.downPaymentInr,
      });
      const summary = rows
        .map((r) => `${r.bikeName} ${formatInr(r.monthlyEmiInr)}/mo`)
        .join("; ");
      const dpLabel = finance.downPaymentInr
        ? formatInr(finance.downPaymentInr)
        : "your chosen down payment";
      return {
        reply: `At ${dpLabel} down over ${finance.tenureMonths} months (${apr}% APR, ${catalogue.city} on-road starting prices): ${summary}. Adjust tenure and down payment on our calculator page:`,
        linkLabel: "Open EMI Calculator Page ↗",
      };
    }

    const emi = computeEmi(
      himalayan.breakdown.totalOnRoadInr,
      0.2,
      finance.tenureMonths,
      apr,
      maxDp
    );
    return {
      reply: `For the ${himalayan.bike.name} (₹${himalayan.breakdown.totalOnRoadInr.toLocaleString("en-IN")} on-road ${catalogue.city}), with 20% down over ${finance.tenureMonths} months at ${apr}% p.a., estimated EMI is ₹${emi.monthlyEmiInr.toLocaleString("en-IN")}/month. You can adjust tenure and down payment on our calculator page:`,
      linkLabel: "Open EMI Calculator Page ↗",
    };
  }

  if (/(test ride|saturday|sunday|book|dealer|slot|showroom)/.test(q)) {
    return {
      reply: `You can schedule a weekend test ride in ${catalogue.city} across local dealerships by filling out the online test ride request form:`,
      linkLabel: "Open Test Ride Lead Form ↗",
    };
  }

  if (/(configure|make it mine|miy|seat|pannier|accessor|colour|color|black|white)/.test(q)) {
    return {
      reply: `Yes, the ${himalayan.bike.name} supports factory colourways and Genuine Motorcycle Accessories including the ${himalayan.bike.min_seat_height_mm}mm Low Ride Seat and touring luggage. You can customize your motorcycle on our configurator page:`,
      linkLabel: "Open Make It Yours Configurator ↗",
    };
  }

  const budgetMatch = q.match(/(\d+(?:\.\d+)?)\s*(?:l|lac|lakh|lakhs)\b/);
  const under3L = budgetMatch && Number.parseFloat(budgetMatch[1]) <= 3;
  if (under3L || /(under 3|3 lakh)/.test(q)) {
    return {
      reply: `Under ₹3 lakh on-road in ${catalogue.city}, the ${classic.bike.name} (₹${classic.breakdown.totalOnRoadInr.toLocaleString("en-IN")}) and ${scram.bike.name} (₹${scram.breakdown.totalOnRoadInr.toLocaleString("en-IN")}) fit the cap. The ${himalayan.bike.name} starts at ₹${himalayan.breakdown.totalOnRoadInr.toLocaleString("en-IN")} on-road. Full specifications are on our website:`,
      linkLabel: "Compare Motorcycles Page ↗",
    };
  }

  return {
    reply: `Based on our ${catalogue.city} lineup, the ${himalayan.bike.name} starts at ₹${himalayan.breakdown.totalOnRoadInr.toLocaleString("en-IN")} on-road (${himalayan.bike.ground_clearance_mm}mm clearance, ${himalayan.bike.min_seat_height_mm}mm low seat option) and the ${scram.bike.name} starts at ₹${scram.breakdown.totalOnRoadInr.toLocaleString("en-IN")} on-road (${scram.bike.std_seat_height_mm}mm seat). You can compare full specifications on our website:`,
    linkLabel: "Compare Motorcycles Page ↗",
  };
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as LegacyChatRequest;
    const skinId = body.skinId || "re";
    const message = (body.message || "").trim();
    if (!message) {
      return NextResponse.json(
        { error: "Please enter a riding question or model." },
        { status: 400 }
      );
    }

    const catalogue = getCatalogue(skinId);
    const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;

    if (!apiKey) {
      return NextResponse.json(deterministicGroundedReply(skinId, message));
    }

    const compactCatalogue = {
      city: catalogue.city,
      financeApr: catalogue.financeRules.defaultInterestRateApr,
      bikes: catalogue.bikes.map((b) => {
        const base = computeOnRoadBreakdown(
          catalogue,
          b.variants[0].ex_showroom_inr,
          0,
          catalogue.city
        );
        return {
          name: b.name,
          category: b.category,
          exShowroomInr: b.variants[0].ex_showroom_inr,
          startingOnRoadInr: base.totalOnRoadInr,
          seatHeightMm: b.std_seat_height_mm,
          lowSeatMm: b.min_seat_height_mm,
          clearanceMm: b.ground_clearance_mm,
          weightKg: b.kerb_weight_kg,
        };
      }),
      accessories: catalogue.accessories.slice(0, 8).map((a) => ({
        name: a.name,
        priceInr: a.price_inr,
      })),
    };

    const systemPrompt = `You are a competent, helpful website chatbot embedded on a traditional static brochure site.
Answer accurately in 2-3 concise plain-text sentences using ONLY this grounded catalogue JSON: ${JSON.stringify(compactCatalogue)}.
Never invent prices or specs. Never mention AI frameworks, APIs, or internal tools.
If the user asks about helmets, apparel, rentals, service, or other-brand bikes, say those are outside this catalogue and still offer a relevant site page.
Return ONLY valid JSON: {"reply": string, "linkLabel": string}
Choose linkLabel from: "Compare Motorcycles Page ↗", "Open Make It Yours Configurator ↗", "Open EMI Calculator Page ↗", "Open Test Ride Lead Form ↗", or "Explore Models Page ↗".`;

    const geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [
            ...(body.history ?? []).slice(-4).map((h) => ({
              role: h.role === "assistant" ? "model" : "user",
              parts: [{ text: h.text }],
            })),
            { role: "user", parts: [{ text: message }] },
          ],
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.2,
          },
        }),
      }
    );

    if (!geminiRes.ok) {
      return NextResponse.json(deterministicGroundedReply(skinId, message));
    }

    const data = await geminiRes.json();
    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (typeof raw !== "string") {
      return NextResponse.json(deterministicGroundedReply(skinId, message));
    }
    const parsed = JSON.parse(raw) as Partial<LegacyChatResponse>;
    if (parsed?.reply && parsed?.linkLabel) {
      return NextResponse.json({
        reply: parsed.reply,
        linkLabel: parsed.linkLabel,
      });
    }
    return NextResponse.json(deterministicGroundedReply(skinId, message));
  } catch {
    return NextResponse.json(deterministicGroundedReply("re", "compare lineup"));
  }
}
