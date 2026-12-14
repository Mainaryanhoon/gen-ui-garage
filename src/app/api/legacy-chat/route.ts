import { NextResponse } from "next/server";
import {
  buildAllBikeEmiOptions,
  computeEmi,
  computeOnRoadBreakdown,
  formatInr,
} from "@/lib/catalogue/builders";
import { isSupportedCity, parseCityFromText } from "@/lib/catalogue/cityPricing";
import { getCatalogue } from "@/lib/catalogue/reCatalogue";
import { matchVariantForColorQuery } from "@/lib/garage/smartRecommendations";
import { detectExplicitBikeMention } from "@/lib/garage/stageGuards";
import { Bike, BikeVariant, Catalogue } from "@/lib/schemas/garage";

interface LegacyChatContext {
  selectedBikeId?: string | null;
  selectedVariantId?: string | null;
  city?: string | null;
}

interface LegacyChatRequest {
  skinId?: string;
  message: string;
  city?: string;
  history?: Array<{ role: "user" | "assistant"; text: string }>;
  context?: LegacyChatContext;
}

interface LegacyChatResponse {
  reply: string;
  linkLabel: string;
}

const ACCESSORY_INTENT_RX =
  /accessor|accesor|acess|pannier|seat|screen|guard|mirror|peg|kit|fit|customi|config/i;

const ACKNOWLEDGEMENT_RX =
  /^\s*(done|ok|okay|sounds good|looks good|great|thanks|thank you|cool|perfect|alright|got it)[!.\s]*$/i;

const SELECTION_RX =
  /\b(works|i'?ll go with|let'?s go with|go with|pick|choose|select|lock in)\b/i;

const VARIANT_TO_BIKE_PATTERNS: Array<{ bikeId: string; re: RegExp }> = [
  {
    bikeId: "scram-440",
    re: /\b(force\s*grey|force\s*gray|force\s*teal|force\s*blue|trail\s*green|trail\s*blue)\b/i,
  },
  {
    bikeId: "classic-350",
    re: /\b(stealth\s*black|redditch|halcyon|emerald|gunmetal|gun\s*grey|commando\s*sand|medallion\s*bronze|madras\s*red|signature\s*white|gorkha\s*green)\b/i,
  },
  {
    bikeId: "himalayan-450",
    re: /\b(kamet\s*white|hanle\s*black|kaza\s*brown|slate\s*poppy|slate|mana\s*black)\b/i,
  },
  {
    bikeId: "guerrilla-450",
    re: /\b(brava\s*blue|yellow\s*ribbon|playa\s*black|twilight\s*blue|shadow\s*ash|peix\s*bronze|smoke\s*silver|apex\s*red|apex\s*black|apex\s*green)\b/i,
  },
  {
    bikeId: "bear-650",
    re: /\b(wild\s*honey|golden\s*shadow|petrol\s*green|two\s*four\s*nine|boardwalk\s*white)\b/i,
  },
];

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

function quoteBike(
  catalogue: Catalogue,
  bikeId: string,
  city?: string,
  variantId?: string | null
) {
  const bike = catalogue.bikes.find((b) => b.id === bikeId) ?? catalogue.bikes[0];
  const variant =
    (variantId ? bike.variants.find((v) => v.id === variantId) : undefined) ??
    [...bike.variants].sort((a, b) => a.ex_showroom_inr - b.ex_showroom_inr)[0];
  const breakdown = computeOnRoadBreakdown(
    catalogue,
    variant.ex_showroom_inr,
    0,
    city || catalogue.city
  );
  return { bike, variant, breakdown };
}

function detectBikeAndVariantInText(
  text: string,
  catalogue: Catalogue
): { bikeId: string | null; variantId: string | null } {
  const trimmed = text.trim();
  if (!trimmed) return { bikeId: null, variantId: null };

  const explicitBike =
    detectExplicitBikeMention(trimmed) ??
    (/\bg[uo]r+[ei]+l+a+\b|\bguerr?illa\b/i.test(trimmed) ? "guerrilla-450" : null);
  if (explicitBike) {
    const bike = catalogue.bikes.find((b) => b.id === explicitBike);
    if (bike) {
      const varMatch = matchVariantForColorQuery(bike, trimmed);
      return {
        bikeId: bike.id,
        variantId: varMatch.matchedByKeyword ? varMatch.variant.id : null,
      };
    }
  }

  for (const { bikeId, re } of VARIANT_TO_BIKE_PATTERNS) {
    if (re.test(trimmed)) {
      const bike = catalogue.bikes.find((b) => b.id === bikeId);
      if (bike) {
        const varMatch = matchVariantForColorQuery(bike, trimmed);
        return {
          bikeId: bike.id,
          variantId: varMatch.matchedByKeyword ? varMatch.variant.id : bike.variants[0].id,
        };
      }
    }
  }

  const q = trimmed.toLowerCase();
  for (const bike of catalogue.bikes) {
    for (const v of bike.variants) {
      const vName = v.name.toLowerCase();
      const vId = v.id.toLowerCase().replace(/-/g, " ");
      if (q.includes(vName) || (vId.length > 2 && q.includes(vId))) {
        return { bikeId: bike.id, variantId: v.id };
      }
    }
  }

  return { bikeId: null, variantId: null };
}

function resolveTargetBike(
  catalogue: Catalogue,
  message: string,
  history?: Array<{ role: "user" | "assistant"; text: string }>,
  context?: LegacyChatContext
): { bike: Bike | null; variant: BikeVariant | null } {
  const fromMsg = detectBikeAndVariantInText(message, catalogue);
  if (fromMsg.bikeId) {
    const bike = catalogue.bikes.find((b) => b.id === fromMsg.bikeId) ?? null;
    if (bike) {
      const variant =
        (fromMsg.variantId
          ? bike.variants.find((v) => v.id === fromMsg.variantId)
          : undefined) ??
        (context?.selectedBikeId === bike.id && context?.selectedVariantId
          ? bike.variants.find((v) => v.id === context.selectedVariantId)
          : undefined) ??
        null;
      return { bike, variant };
    }
  }

  if (context?.selectedBikeId) {
    const bike = catalogue.bikes.find((b) => b.id === context.selectedBikeId) ?? null;
    if (bike) {
      const msgColor = matchVariantForColorQuery(
        bike,
        message,
        context.selectedVariantId ?? undefined
      );
      const variant = msgColor.matchedByKeyword
        ? bike.variants.find((v) => v.id === msgColor.variant.id) ?? null
        : context.selectedVariantId
          ? bike.variants.find((v) => v.id === context.selectedVariantId) ?? null
          : null;
      return { bike, variant };
    }
  }

  if (history?.length) {
    for (let i = history.length - 1; i >= 0; i--) {
      const entry = history[i];
      if (!entry?.text) continue;
      const hit = detectBikeAndVariantInText(entry.text, catalogue);
      if (hit.bikeId) {
        const bike = catalogue.bikes.find((b) => b.id === hit.bikeId) ?? null;
        if (bike) {
          let variant = hit.variantId
            ? bike.variants.find((v) => v.id === hit.variantId) ?? null
            : null;
          if (!variant) {
            const msgColor = matchVariantForColorQuery(bike, message);
            if (msgColor.matchedByKeyword) {
              variant = bike.variants.find((v) => v.id === msgColor.variant.id) ?? null;
            }
          }
          return { bike, variant };
        }
      }
    }
  }

  return { bike: null, variant: null };
}

function deterministicGroundedReply(
  skinId: string,
  message: string,
  city?: string,
  history?: Array<{ role: "user" | "assistant"; text: string }>,
  context?: LegacyChatContext
): LegacyChatResponse {
  const catalogue = getCatalogue(skinId);
  const msgCity = parseCityFromText(message);
  const ctxCity = context?.city && isSupportedCity(context.city) ? context.city : undefined;
  const reqCity = city && isSupportedCity(city) ? city : undefined;
  const pricingCity = msgCity ?? ctxCity ?? reqCity ?? catalogue.city;

  const q = (message || "").toLowerCase();
  const { bike: resolvedBike, variant: resolvedVariant } = resolveTargetBike(
    catalogue,
    message,
    history,
    context
  );

  const himalayan = quoteBike(catalogue, "himalayan-450", pricingCity);
  const scram = quoteBike(catalogue, "scram-440", pricingCity);
  const classic = quoteBike(catalogue, "classic-350", pricingCity);

  const activeQuoted = resolvedBike
    ? quoteBike(catalogue, resolvedBike.id, pricingCity, resolvedVariant?.id)
    : null;

  if (/offer|discount|deal|promo|scheme|exchange|cashback|festival/i.test(q)) {
    return {
      reply: `I don't have live dealership offers, exchange bonuses, or festival schemes connected here yet—your selected ${pricingCity} dealer will confirm any active promotions during your test ride. In the meantime, I can adjust your build, EMI plan, or book your test ride.`,
      linkLabel: "Open Test Ride Lead Form ↗",
    };
  }

  if (/(helmet|jacket|glove|apparel|riding gear)/.test(q)) {
    return {
      reply: `Riding gear and helmets are not listed in this motorcycle catalogue. I can share ${pricingCity} on-road motorcycle details or point you to the models page.`,
      linkLabel: "Explore Models Page ↗",
    };
  }

  if (ACKNOWLEDGEMENT_RX.test(message) && activeQuoted) {
    return {
      reply: `Keeping the ${activeQuoted.bike.name} (${activeQuoted.variant.name}) selected at ₹${activeQuoted.breakdown.totalOnRoadInr.toLocaleString("en-IN")} on-road in ${pricingCity}. Use the links above or ask about finance, accessories, specifications, or test-ride booking.`,
      linkLabel: `View ${activeQuoted.bike.name} Brochure Page ↗`,
    };
  }

  if (ACCESSORY_INTENT_RX.test(q)) {
    const target = activeQuoted ?? himalayan;
    const accs = catalogue.accessories
      .filter((a) => a.compatible_bike_ids.includes(target.bike.id))
      .slice(0, 6);
    const names = accs.map((a) => a.name).join(", ");
    return {
      reply: `For the ${target.bike.name}, Genuine Motorcycle Accessories include ${names}${accs.length >= 6 ? ", and more" : ""} — all compatible with your build. Configure colours, seats, and touring kit on our configurator:`,
      linkLabel: "Open Make It Yours Configurator ↗",
    };
  }

  if (/(emi|loan|finance|monthly|down payment|downpayment|tenure)/.test(q)) {
    const finance = parseFinanceIntent(message);
    const apr = catalogue.financeRules.defaultInterestRateApr;
    const maxDp = catalogue.financeRules.maxDownPaymentPct;

    if (activeQuoted) {
      const emi = computeEmi(
        activeQuoted.breakdown.totalOnRoadInr,
        0.2,
        finance.tenureMonths,
        apr,
        maxDp
      );
      return {
        reply: `For the ${activeQuoted.bike.name} (${activeQuoted.variant.name}, ₹${activeQuoted.breakdown.totalOnRoadInr.toLocaleString("en-IN")} on-road ${pricingCity}), with 20% down over ${finance.tenureMonths} months at ${apr}% p.a., estimated EMI is ₹${emi.monthlyEmiInr.toLocaleString("en-IN")}/month. You can adjust tenure and down payment on our calculator page:`,
        linkLabel: "Open EMI Calculator Page ↗",
      };
    }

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
    const bikeNote = activeQuoted ? ` for the ${activeQuoted.bike.name}` : "";
    return {
      reply: `You can schedule a weekend test ride${bikeNote} in ${pricingCity} across local dealerships by filling out the online test ride request form:`,
      linkLabel: "Open Test Ride Lead Form ↗",
    };
  }

  if (/(ktm|triumph|honda|bmw|harley|yamaha|duke)/.test(q)) {
    const target = activeQuoted ?? himalayan;
    return {
      reply: `This site covers the ${pricingCity} Royal Enfield lineup. The ${target.bike.name} starts at ₹${target.breakdown.totalOnRoadInr.toLocaleString("en-IN")} on-road with ${target.bike.ground_clearance_mm}mm clearance; compare models on our website:`,
      linkLabel: "Compare Motorcycles Page ↗",
    };
  }

  if (/(rent|rental|tour package|guided tour)/.test(q)) {
    return {
      reply: `Motorcycle rentals and guided tours aren't connected in this chat. I can compare ${pricingCity} on-road lineup pricing, configure accessories, estimate EMI, or help book a test ride.`,
      linkLabel: "Open Test Ride Lead Form ↗",
    };
  }

  if (/(configure|make it mine|miy|colour|color|black|white|grey|gray|blue|red|green)/.test(q)) {
    const target = activeQuoted ?? himalayan;
    return {
      reply: `Yes, the ${target.bike.name} (${target.variant.name}) supports factory colourways and Genuine Motorcycle Accessories including touring luggage and ergonomic seats. You can customize your motorcycle on our configurator page:`,
      linkLabel: "Open Make It Yours Configurator ↗",
    };
  }

  if (activeQuoted && (SELECTION_RX.test(message) || detectBikeAndVariantInText(message, catalogue).bikeId)) {
    return {
      reply: `The ${activeQuoted.bike.name} (${activeQuoted.variant.name}) is ₹${activeQuoted.breakdown.totalOnRoadInr.toLocaleString("en-IN")} on-road in ${pricingCity} with ${activeQuoted.bike.std_seat_height_mm}mm seat height and ${activeQuoted.bike.ground_clearance_mm}mm ground clearance. View full specs and colourways on the brochure page:`,
      linkLabel: `View ${activeQuoted.bike.name} Brochure Page ↗`,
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

  if (activeQuoted) {
    return {
      reply: `You're viewing the ${activeQuoted.bike.name} (${activeQuoted.variant.name}) at ₹${activeQuoted.breakdown.totalOnRoadInr.toLocaleString("en-IN")} on-road in ${pricingCity} (${activeQuoted.bike.ground_clearance_mm}mm clearance, ${activeQuoted.bike.std_seat_height_mm}mm seat). Explore specifications, finance, or test-ride options on our website:`,
      linkLabel: `View ${activeQuoted.bike.name} Brochure Page ↗`,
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

    const pricingCity = body.city || body.context?.city || getCatalogue(skinId).city;
    return NextResponse.json(
      deterministicGroundedReply(skinId, message, pricingCity, body.history, body.context)
    );
  } catch {
    return NextResponse.json(deterministicGroundedReply("re", "compare lineup"));
  }
}
