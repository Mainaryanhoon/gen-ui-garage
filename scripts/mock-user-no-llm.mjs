/**
 * Mock user walk — production server with ALL LLM keys stripped (no Gemini/ADK).
 * Probes UI + /api/garage edge cases and reports findings (no fixes).
 */
import { chromium } from "playwright";
import { spawn, execSync } from "node:child_process";
import fs from "node:fs";

const PORT = 3103;
const BASE = `http://127.0.0.1:${PORT}`;
const cachedChrome =
  "/home/aryansingh/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome";

const findings = [];
const passed = [];

function note(severity, title, detail) {
  findings.push({ severity, title, detail });
}
function ok(msg) {
  passed.push(msg);
}

function killPort(port) {
  try {
    execSync(`fuser -k ${port}/tcp`, { stdio: "ignore" });
  } catch {
    /* */
  }
}

async function garageApi(message, state, rider, sessionId = "mock-no-llm", action = "prompt") {
  const res = await fetch(`${BASE}/api/garage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      sessionId,
      message,
      action,
      state,
      rider,
    }),
  });
  const json = await res.json();
  return { status: res.status, ...json };
}

function defaultRider() {
  return {
    riderName: "Rider",
    city: "Mumbai",
    style: "open",
    budgetOnRoadInr: 300000,
    destination: "Mumbai daily commute",
    travelMonth: "Flexible",
    riderHeight: "5'8\"",
    pillion: "solo",
  };
}

function defaultState(catalogueBike = "himalayan-450") {
  return {
    selectedBikeId: catalogueBike,
    selectedVariantId: "hanle-black",
    selectedAccessoryIds: [],
    downPaymentPct: 0.2,
    downPaymentInr: null,
    tenureMonths: 36,
    selectedDealerId: null,
    selectedDay: "Saturday",
    selectedSlot: null,
    bookingReference: null,
    discoveryStep: 0,
  };
}

async function waitForServer() {
  for (let i = 0; i < 80; i++) {
    try {
      if ((await fetch(BASE)).ok) return;
    } catch {
      /* */
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error("Server not ready");
}

console.log("Building…");
execSync("npm run build", { stdio: "inherit" });

killPort(PORT);
const noLlmEnv = {
  ...process.env,
  NODE_ENV: "production",
  GEMINI_API_KEY: "",
  GOOGLE_API_KEY: "",
  GOOGLE_GENAI_API_KEY: "",
  GOOGLE_APPLICATION_CREDENTIALS: "",
  GOOGLE_CLOUD_PROJECT: "",
};

const server = spawn("npx", ["next", "start", "-p", String(PORT), "-H", "127.0.0.1"], {
  stdio: "ignore",
  env: noLlmEnv,
});

try {
  await waitForServer();

  // --- API matrix (deterministic only) ---
  const rider = defaultRider();
  let state = defaultState();

  const cases = [
    ["under 3L compare", "I want to buy a bike under 3 lakhs suggest me a good bike", "ComparisonCard"],
    ["2L + 6m EMI", "i will do the downpayment of 2 lakhs and want just max of 6 months of emi what options do i have?", "CalculatorCard"],
    ["36m EMI", "What would the monthly EMI be for 36 months?", "CalculatorCard"],
    ["competitor only", "Compare Himalayan 450 with KTM 390 Adventure", null],
    ["helmets off-script", "Do you sell riding helmets?", null],
    ["classic madras", "classic works, show accessories and switch to Madras Red", "ConfigCard"],
    ["garbled", "asdf qwer zxcv", null],
  ];

  const whitespaceOnly = await garageApi("   ", state, rider, "api-whitespace");
  if (whitespaceOnly.status !== 400 || whitespaceOnly.error !== "Please enter a riding question or model.") {
    note("high", "Whitespace-only prompt must return 400", JSON.stringify(whitespaceOnly).slice(0, 160));
  } else {
    ok("Whitespace-only garage prompt returns 400");
  }

  const legacyWs = await fetch(`${BASE}/api/legacy-chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ skinId: "re", message: "   " }),
  });
  const legacyWsJson = await legacyWs.json();
  if (legacyWs.status !== 400 || legacyWsJson.error !== "Please enter a riding question or model.") {
    note("high", "Whitespace legacy-chat must return 400", JSON.stringify(legacyWsJson).slice(0, 120));
  } else {
    ok("Whitespace-only legacy-chat returns 400");
  }

  const compound = await garageApi(
    "Himalayan Hanle Black with low ride seat and panniers — what is my 36 month EMI?",
    state,
    rider,
    "api-compound-emi"
  );
  if (compound.response?.component !== "CalculatorCard") {
    note("med", "Compound configure+EMI must open CalculatorCard only", compound.response?.component);
  } else if (
    compound.response?.secondaryComponents?.length
  ) {
    note("high", "CalculatorCard must not stack on ConfigCard", String(compound.response?.secondaryComponents?.length));
  } else {
    ok(`Compound configure+EMI: component=${compound.response?.component}`);
  }
  if (compound.nextState) state = compound.nextState;

  for (const [label, msg, expectComponent] of cases) {
    const out = await garageApi(msg, state, rider, `api-${label}`);
    if (out.engine && out.engine !== "grounded-deterministic" && !out.engine.includes("off_script")) {
      note("high", `API used LLM for: ${label}`, `engine=${out.engine}`);
    } else {
      ok(`API ${label}: engine=${out.engine || "n/a"}`);
    }
    if (msg.includes("**") && out.response?.assistantMessage?.includes("**")) {
      note("med", "Markdown leak", label);
    }
    if (expectComponent && out.response?.component !== expectComponent) {
      note("med", `Wrong component: ${label}`, `expected ${expectComponent}, got ${out.response?.component}`);
    }
    if (label === "under 3L compare" && out.nextState?.selectedBikeId === "himalayan-450") {
      note("high", "BTR still Himalayan after ₹3L compare", JSON.stringify(out.nextState));
    }
    if (label === "2L + 6m EMI" && out.nextState?.tenureMonths !== 6) {
      note("med", "6m EMI tenure not set", String(out.nextState?.tenureMonths));
    }
    if (label === "2L + 6m EMI" && out.nextState?.downPaymentInr !== 200000) {
      note("high", "₹2L down must store exact 200000 INR", String(out.nextState?.downPaymentInr));
    }
    if (out.nextState) state = out.nextState;
  }

  // Guerrilla colour swap — same asset expected (known gap)
  state.selectedBikeId = "guerrilla-450";
  state.selectedVariantId = "apex-red";
  const g1 = await garageApi("configure guerrilla apex red", state, rider, "guerrilla-red");
  state = g1.nextState ?? state;
  state.selectedVariantId = "twilight-blue";
  const g2 = await garageApi("switch to twilight blue", state, rider, "guerrilla-blue");
  if (g2.response?.component === "ConfigCard") {
    const props = g2.response.props;
    const v1 = g1.response?.props?.selectedVariant?.image_url;
    const v2 = props?.selectedVariant?.image_url;
    if (v1 && v2 && v1 === v2) {
      note("high", "Guerrilla 450 colour swatch does not change photo (duplicate assets)", `${v1}`);
    } else {
      ok("Guerrilla variant images differ");
    }
  }

  const offersApi = await garageApi(
    "are there any offers running currently",
    state,
    rider,
    "api-offers"
  );
  const offersMsg = String(offersApi.response?.assistantMessage || "");
  if (!/don't have live dealership offers/i.test(offersMsg) || /rental|Spiti/i.test(offersMsg)) {
    note("high", "Offers reply must be honest without rentals/Spiti", offersMsg.slice(0, 160));
  } else {
    ok("Honest offers /api/garage reply");
  }

  const bookPowai = await garageApi("book a slot on powai sat", state, rider, "api-book-powai");
  if (bookPowai.response?.component !== "BookingCard") {
    note("high", "Powai sat must open BookingCard", bookPowai.response?.component);
  } else if (bookPowai.nextState?.selectedSlot !== null) {
    note("med", "Booking without time must keep selectedSlot null", String(bookPowai.nextState?.selectedSlot));
  } else {
    ok("Powai Saturday booking without auto slot");
  }

  // Legacy chat — no Gemini
  const legacy = await fetch(`${BASE}/api/legacy-chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      skinId: "re",
      message: "2 lakhs down 6 months EMI options",
    }),
  }).then((r) => r.json());
  if (legacy.reply && !legacy.linkLabel) {
    note("low", "legacy-chat missing linkLabel", JSON.stringify(legacy).slice(0, 120));
  } else {
    ok("legacy-chat deterministic reply + link");
  }

  const legacyAcc = await fetch(`${BASE}/api/legacy-chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      skinId: "re",
      message: "himalayan works for me but what accesories are available and should i go with",
    }),
  }).then((r) => r.json());
  if (!/Genuine Motorcycle Accessories/i.test(legacyAcc.reply || "")) {
    note("high", "Legacy accessory typo must route to configurator", JSON.stringify(legacyAcc).slice(0, 160));
  } else {
    ok("legacy-chat Himalayan accessories intent");
  }

  // --- Playwright mock user ---
  const browser = await chromium.launch({
    headless: true,
    ...(fs.existsSync(cachedChrome) ? { executablePath: cachedChrome } : {}),
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const consoleErrors = [];
  page.on("console", (m) => {
    if (m.type() === "error") consoleErrors.push(m.text());
  });
  page.on("pageerror", (e) => consoleErrors.push(e.message));

  await page.goto(BASE, { waitUntil: "networkidle" });
  const modelsNav = page.getByTestId("brochure-nav-models");
  if (await modelsNav.count()) {
    await modelsNav.click();
    if (await page.getByTestId("brochure-page-models").isVisible()) {
      ok("Left mock Models page navigates");
    } else {
      note("med", "Left mock Models page did not appear", "");
    }
  }
  if (!(await page.getByTestId("arrival-carousel-img").isVisible())) {
    note("med", "Arrival carousel img not visible on cold load", "");
  } else {
    ok("Arrival carousel visible");
  }
  if (!(await page.getByTestId("starter-preset-chips").isVisible())) {
    note("low", "Starter chips missing on cold load", "");
  }

  await page.locator("#garage-prompt").fill("under 3 lakhs for Mumbai");
  await page.getByRole("button", { name: /^Ask/i }).click();
  await page.waitForSelector("#comparison-heading", { timeout: 20000 });
  if (await page.getByTestId("starter-preset-chips").isVisible()) {
    note("med", "Starter chips still visible after first prompt", "");
  } else {
    ok("Starter chips hidden after interaction");
  }

  // Rapid double Ask
  await page.locator("#garage-prompt").fill("Estimate EMI");
  const btn = page.getByRole("button", { name: /^Ask/i });
  await btn.click();
  try {
    await btn.click({ timeout: 500 });
  } catch {
    /* disabled while sending — good */
  }
  await page.waitForTimeout(2000);

  // Priya persona funnel: Spiti handoff → config (low seat / panniers) → EMI → Saturday booking → HandoffBrief
  await page.goto(`${BASE}/?persona=priya`, { waitUntil: "networkidle" });
  await page.waitForSelector("#comparison-heading", { timeout: 20000 });
  const priyaLineup = await page.locator("body").innerText();
  if (!/Spiti Valley Lineup|Himalayan 450/i.test(priyaLineup)) {
    note("high", "Priya persona handoff missing Spiti/Himalayan lineup", priyaLineup.slice(0, 180));
  } else {
    ok("Priya persona Spiti arrival lineup");
  }
  await page.getByRole("button", { name: /Build & Customise/i }).first().click();
  await page.waitForSelector("#config-heading", { timeout: 20000 });
  const configBody = await page.locator("body").innerText();
  if (!/Low Ride Seat|Pannier|low seat/i.test(configBody)) {
    note("med", "Priya config stage missing low seat / panniers copy", configBody.slice(0, 200));
  } else {
    ok("Priya config shows low seat / panniers");
  }
  await page.getByRole("button", { name: /Estimate EMI/i }).first().click();
  await page.waitForSelector("#calc-heading, #calc-heading-dock", { timeout: 20000 });
  await page.getByRole("button", { name: /Book Mumbai Test Ride/i }).first().click();
  await page.waitForSelector("#booking-heading", { timeout: 20000 });
  const satBtn = page.getByRole("button", { name: /Saturday/i });
  if (await satBtn.count()) await satBtn.first().click();
  await page.getByTestId("booking-slot-pills").getByRole("button", { name: /10:00 AM/i }).click();
  await page.getByRole("button", { name: /Confirm Test Ride Slot/i }).click();
  await page.waitForSelector("#handoff-heading", { timeout: 20000 });
  ok("Priya funnel → HandoffBrief");

  // Stage tab jump while loading
  await page.getByRole("button", { name: /2\. Make It Mine/i }).click();
  await page.waitForTimeout(1500);

  const body = await page.locator("body").innerText();
  if (body.includes("**")) note("med", "Markdown ** visible in UI", body.slice(0, 200));

  if (consoleErrors.length) {
    note("med", "Browser console errors", consoleErrors.slice(0, 5).join(" | "));
  } else {
    ok("No browser console errors in mock run");
  }

  await browser.close();

  console.log("\n========== MOCK USER RUN (NO GEMINI) ==========");
  console.log(`Passed checks: ${passed.length}`);
  passed.forEach((p) => console.log(`  ✓ ${p}`));
  console.log(`\nFindings: ${findings.length}`);
  for (const f of findings) {
    console.log(`  [${f.severity}] ${f.title}`);
    if (f.detail) console.log(`       ${f.detail}`);
  }
  if (findings.some((f) => f.severity === "high")) process.exitCode = 1;
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  try {
    server.kill("SIGTERM");
  } catch {
    /* */
  }
  killPort(PORT);
}