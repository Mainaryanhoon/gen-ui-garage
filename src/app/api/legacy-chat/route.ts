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
  city?: string;
  history?: Array<{ role: "user" | "assistant"; text: string }>;
}

interface LegacyChatResponse {
  reply: string;
  linkLabel: string;
}

const ACCESSORY_INTENT_RX =
  /accessor|accesor|acess|pannier|seat|screen|guard|mirror|peg|kit|fit|customi|config/i;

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
  if (lakhDp && /(down\s*payment|downpayment|\bdown\b|emi|finance)/.test(q)) {
    downPaymentInr = Math.round(Number.parseFloat(lakhDp[1]) * 100000);
  }

  const wantsLineupOptions =
    /(what options|options do i have|which bike)/.test(q) ||
    (downPaymentInr !== undefined && tenureMonths === 6);

  return { tenureMonths, downPaymentInr, wantsLineupOptions };
}

function quoteBike(catalogue: ReturnType<typeof getCatalogue>, bikeId: string, city?: string) {
  const bike = catalogue.bikes.find((b) => b.id === bikeId) ?? catalogue.bikes[0];
  const variant = [...bike.variants].sort((a, b) => a.ex_showroom_inr - b.ex_showroom_inr)[0];
  const breakdown = computeOnRoadBreakdown(
    catalogue,
    variant.ex_showroom_inr,
    0,
    city || catalogue.city
  );
  return { bike, variant, breakdown };
}

function bikeFromMessage(q: string, catalogue: ReturnType<typeof getCatalogue>) {
  if (/classic/.test(q)) return quoteBike(catalogue, "classic-350");
  if (/scram/.test(q)) return quoteBike(catalogue, "scram-440");
  if (/guerrilla/.test(q)) return quoteBike(catalogue, "guerrilla-450");
  if (/bear/.test(q)) return quoteBike(catalogue, "bear-650");
  return quoteBike(catalogue, "himalayan-450");
}

function deterministicGroundedReply(
  skinId: string,
  message: string,
  city?: string
): LegacyChatResponse {
  const catalogue = getCatalogue(skinId);
  const pricingCity = city || catalogue.city;
  const q = (message || "").toLowerCase();
  const himalayan = quoteBike(catalogue, "himalayan-450", pricingCity);
  const scram = quoteBike(catalogue, "scram-440", pricingCity);
  const classic = quoteBike(catalogue, "classic-350", pricingCity);

  if (/offer|discount|deal|promo|scheme|exchange|cashback|festival/i.test(q)) {
    return {
      reply: `I don't have live dealership offers, exchange bonuses, or festival schemes connected here yet—your selected ${pricingCity} dealer will confirm any active promotions during your test ride. In the meantime, I can adjust your build, EMI plan, or book your test ride.`,
      linkLabel: "Open Test Ride Lead Form ↗",
    };
  }

  if (/(helmet|jacket|glove|apparel|riding gear)/.test(q)) {
    return {
      reply:
        "Riding gear and helmets are not listed in this motorcycle catalogue. I can share Mumbai on-road motorcycle details or point you to the models page.",
      linkLabel: "Explore Models Page ↗",
    };
  }

  if (ACCESSORY_INTENT_RX.test(q)) {
    const { bike } = bikeFromMessage(q, catalogue);
    const accs = catalogue.accessories
      .filter((a) => a.compatible_bike_ids.includes(bike.id))
      .slice(0, 6);
    const names = accs.map((a) => a.name).join(", ");
    return {
      reply: `For the ${bike.name}, Genuine Motorcycle Accessories include ${names}${accs.length >= 6 ? ", and more" : ""} — all compatible with your build. Configure colours, seats, and touring kit on our configurator:`,
      linkLabel: "Open Make It Yours Configurator ↗",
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
        reply: `At ${dpLabel} down over ${finance.tenureMonths} months (${apr}% APR, ${pricingCity} on-road starting prices): ${summary}. Adjust tenure and down payment on our calculator page:`,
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
      reply: `For the ${himalayan.bike.name} (₹${himalayan.breakdown.totalOnRoadInr.toLocaleString("en-IN")} on-road ${pricingCity}), with 20% down over ${finance.tenureMonths} months at ${apr}% p.a., estimated EMI is ₹${emi.monthlyEmiInr.toLocaleString("en-IN")}/month. You can adjust tenure and down payment on our calculator page:`,
      linkLabel: "Open EMI Calculator Page ↗",
    };
  }

  if (/(test ride|saturday|sunday|book|dealer|slot|showroom)/.test(q)) {
    return {
      reply: `You can schedule a weekend test ride in ${pricingCity} across local dealerships by filling out the online test ride request form:`,
      linkLabel: "Open Test Ride Lead Form ↗",
    };
  }

  if (/(ktm|triumph|honda|bmw|harley|yamaha|duke)/.test(q)) {
    return {
      reply: `This site covers the ${pricingCity} Royal Enfield lineup. The ${himalayan.bike.name} starts at ₹${himalayan.breakdown.totalOnRoadInr.toLocaleString("en-IN")} on-road with ${himalayan.bike.ground_clearance_mm}mm clearance; compare those models on our website:`,
      linkLabel: "Compare Motorcycles Page ↗",
    };
  }

  if (/(rent|rental|tour package|guided tour)/.test(q)) {
    return {
      reply: `Motorcycle rentals and guided tours aren't connected in this chat. I can compare ${pricingCity} on-road lineup pricing, configure accessories, estimate EMI, or help book a test ride.`,
      linkLabel: "Open Test Ride Lead Form ↗",
    };
  }

  if (/(configure|make it mine|miy|colour|color|black|white)/.test(q)) {
    return {
      reply: `Yes, the ${himalayan.bike.name} supports factory colourways and Genuine Motorcycle Accessories including touring luggage and ergonomic seats. You can customize your motorcycle on our configurator page:`,
      linkLabel: "Open Make It Yours Configurator ↗",
    };
  }

  const budgetMatch = q.match(/(\d+(?:\.\d+)?)\s*(?:l|lac|lakh|lakhs)\b/);
  const under3L = budgetMatch && Number.parseFloat(budgetMatch[1]) <= 3;
  if (under3L || /(under 3|3 lakh)/.test(q)) {
    return {
      reply: `Under ₹3 lakh on-road in ${pricingCity}, the ${classic.bike.name} (on-road ₹${classic.breakdown.totalOnRoadInr.toLocaleString("en-IN")}) and ${scram.bike.name} (on-road ₹${scram.breakdown.totalOnRoadInr.toLocaleString("en-IN")}) fit the cap. The ${himalayan.bike.name} starts at on-road ₹${himalayan.breakdown.totalOnRoadInr.toLocaleString("en-IN")}. Full specifications are on our website:`,
      linkLabel: "Compare Motorcycles Page ↗",
    };
  }

  return {
    reply: `Based on our ${pricingCity} lineup, the ${himalayan.bike.name} starts at on-road ₹${himalayan.breakdown.totalOnRoadInr.toLocaleString("en-IN")} (${himalayan.bike.ground_clearance_mm}mm clearance) and the ${scram.bike.name} starts at on-road ₹${scram.breakdown.totalOnRoadInr.toLocaleString("en-IN")} (${scram.bike.std_seat_height_mm}mm seat). You can compare full specifications on our website:`,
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

    const pricingCity = body.city || getCatalogue(skinId).city;
    return NextResponse.json(deterministicGroundedReply(skinId, message, pricingCity));
  } catch {
    return NextResponse.json(deterministicGroundedReply("re", "compare lineup"));
  }
}