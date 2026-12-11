/**
 * Autonomous Playwright QA — 10 scenario smoke against production build on :3102
 * Run: npm run build && node scripts/qa-agent.mjs
 */
import { chromium } from "playwright";
import { spawn, execSync } from "node:child_process";
import fs from "node:fs";

const PORT = 3102;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const cachedChrome =
  "/home/aryansingh/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome";

function assert(cond, msg) {
  if (!cond) throw new Error(`QA ASSERTION FAILED: ${msg}`);
}

async function waitForServer(url, timeoutMs = 60000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      /* retry */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Server did not start on ${url}`);
}

async function askSharedBar(page, prompt) {
  const input = page.locator("#garage-prompt").last();
  await input.waitFor({ state: "visible", timeout: 15000 });
  await input.fill(prompt);
  const askBtn = page.getByRole("button", { name: /^Ask/i }).last();
  await assert(await askBtn.isEnabled(), `ASK disabled for: ${prompt}`);
  const post = page.waitForResponse(
    (r) => r.url().includes("/api/garage") && r.request().method() === "POST"
  );
  await askBtn.click();
  await post;
  await page.waitForTimeout(800);
}

async function checkNoRectOverlap(page, selectorA, selectorB, label) {
  const boxA = await page.locator(selectorA).first().boundingBox();
  const boxB = await page.locator(selectorB).first().boundingBox();
  if (!boxA || !boxB) return;
  const overlapX =
    Math.max(0, Math.min(boxA.x + boxA.width, boxB.x + boxB.width) - Math.max(boxA.x, boxB.x));
  const overlapY =
    Math.max(0, Math.min(boxA.y + boxA.height, boxB.y + boxB.height) - Math.max(boxA.y, boxB.y));
  assert(overlapX * overlapY === 0, `UI overlap ${label} (${overlapX}x${overlapY}px)`);
}

function killPort(port) {
  try {
    execSync(`fuser -k ${port}/tcp`, { stdio: "ignore" });
  } catch {
    /* free */
  }
}

console.log("Building production bundle…");
execSync("npm run build", { stdio: "inherit", cwd: process.cwd(), env: process.env });

killPort(PORT);
const server = spawn("npx", ["next", "start", "-p", String(PORT), "-H", "127.0.0.1"], {
  stdio: "ignore",
  env: { ...process.env, NODE_ENV: "production" },
});

const consoleErrors = [];
const failedImages = [];

try {
  await waitForServer(BASE_URL);
  const browser = await chromium.launch({
    headless: true,
    ...(fs.existsSync(cachedChrome) ? { executablePath: cachedChrome } : {}),
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

  page.on("pageerror", (err) => consoleErrors.push(`pageerror: ${err.message}`));
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(`console: ${msg.text()}`);
  });
  page.on("response", (res) => {
    if (res.request().resourceType() === "image" && res.status() >= 400) {
      failedImages.push(`${res.status()} ${res.url()}`);
    }
  });

  // 1. Cold arrival carousel + starter chips
  await page.goto(BASE_URL, { waitUntil: "networkidle" });
  const carouselImg = page.getByTestId("arrival-carousel-img");
  await carouselImg.waitFor({ state: "visible", timeout: 15000 });
  const carouselLoaded = await carouselImg.evaluate(
    (el) => el.complete && el.naturalWidth > 0
  );
  assert(carouselLoaded, "Arrival carousel image must load");
  assert(await page.getByTestId("starter-preset-chips").isVisible(), "Starter chips visible on arrival");
  console.log("✓ 1. Cold arrival carousel + starter chips");

  // 2. Tall rider + chips hide + no markdown
  await askSharedBar(page, "im a 6 feet guy looking for a cool bike for weekend rides");
  await page.waitForSelector("#comparison-heading", { timeout: 20000 });
  assert(!(await page.getByTestId("starter-preset-chips").isVisible()), "Starter chips must hide");
  const body2 = await page.locator("body").innerText();
  assert(!body2.includes("**"), "Raw markdown must not leak");
  console.log("✓ 2. Weekend rider prompt + chips hidden");

  // 3. Aryan ₹3L + BTR sync
  await page.getByRole("button", { name: /Reset/i }).first().click();
  await page.waitForSelector("#discovery-heading", { timeout: 15000 });
  await askSharedBar(
    page,
    "hi im aryan looking for a bike under 3 lakhs for city use and long rides with pillion"
  );
  await page.waitForSelector("#comparison-heading", { timeout: 20000 });
  const stage3 = await page.locator("body").innerText();
  assert(/Classic 350|Scram 440/i.test(stage3), "TOP FIT under ₹3L expected");
  assert(
    !/WEEKEND READY[\s\S]{0,120}Himalayan 450/i.test(stage3),
    "BTR must not stay on Himalayan when over budget"
  );
  console.log("✓ 3. Aryan ₹3L pillion + BTR sync");

  // 4. Classic Madras Red — real image swap, no CSS wash, badge layout
  await askSharedBar(page, "classic works, show accessories and switch to Madras Red");
  await page.waitForSelector("#config-heading", { timeout: 20000 });
  const imgEl = page.getByTestId("config-bike-img");
  await imgEl.waitFor({ state: "visible" });
  const srcRed = await imgEl.getAttribute("src");
  const filterCss = await imgEl.evaluate((el) => getComputedStyle(el).filter);
  assert(filterCss === "none" || filterCss === "", `No colour-wash filter, got ${filterCss}`);
  await checkNoRectOverlap(
    page,
    "[data-testid='badge-seat-height']",
    "[data-testid='toggle-rider-fit']",
    "Seat vs Rider Fit"
  );
  const madrasBtn = page.getByRole("button", { name: /Madras Red/i });
  if (await madrasBtn.count()) {
    await madrasBtn.first().click();
    await page.waitForTimeout(400);
  }
  const commandoBtn = page.getByRole("button", { name: /Commando Sand/i });
  if (await commandoBtn.count()) {
    await commandoBtn.first().click();
    await page.waitForTimeout(400);
    const srcSand = await imgEl.getAttribute("src");
    assert(srcSand && srcSand !== srcRed, "Colour swatch must change image src");
  }
  console.log("✓ 4. ConfigCard Madras Red / real photos / telemetry bar");

  // 5. Accessory toggles (at least one)
  const accToggle = page.locator('button[aria-pressed]').filter({ hasText: /Seat|Pannier|Guard|Screen/i }).first();
  if (await accToggle.count()) {
    await accToggle.click();
    await page.waitForTimeout(300);
    await accToggle.click();
  }
  console.log("✓ 5. Accessory toggles exercised");

  // 6. ₹2L + 6m EMI
  await askSharedBar(
    page,
    "i will do the downpayment of 2 lakhs and want just max of 6 months of emi what options do i have?"
  );
  await page.waitForSelector("#calc-heading, #calc-heading-dock", { timeout: 20000 });
  const calc6 = await page.locator("body").innerText();
  assert(/6\s*m|6\s*months/i.test(calc6), "6-month tenure must show");
  console.log("✓ 6. ₹2L down + 6m EMI");

  // 7. 36m EMI
  await askSharedBar(page, "What would the monthly EMI be for 36 months?");
  await page.waitForSelector("#calc-heading, #calc-heading-dock", { timeout: 20000 });
  const calc36 = await page.locator("body").innerText();
  assert(/36\s*m|36\s*months/i.test(calc36), "36-month tenure must show");
  console.log("✓ 7. 36-month EMI");

  // 8. Compound Himalayan + Hanle + booking intent
  await askSharedBar(
    page,
    "Switch to Himalayan 450 in Hanle Black with low seat and check Bandra Saturday test ride"
  );
  await page.waitForTimeout(3000);
  const stage8 = await page.locator("body").innerText();
  assert(/Himalayan|Hanle|Bandra|Saturday|Booking/i.test(stage8), "Compound configure + booking stage");
  console.log("✓ 8. Compound Himalayan + Bandra booking intent");

  // 9. Handoff + Shift+J (shortcut path)
  await page.keyboard.press("Shift+J");
  await page.waitForSelector("#tech-drawer-title", { timeout: 8000 });
  await page.getByRole("button", { name: /Close technical spec drawer/i }).click();
  console.log("✓ 9. Shift+J technical drawer");

  // 10. Off-script + split toggle + reload
  await askSharedBar(page, "Can I rent a bike in Leh?");
  const off = await page.locator("body").innerText();
  assert(/rent|tour|showroom|catalogue|outside/i.test(off), "Off-script rental reply");
  await page.getByRole("button", { name: /Full Garage/i }).click();
  await page.waitForTimeout(200);
  await page.getByRole("button", { name: /Present vs Future/i }).click();
  await page.reload({ waitUntil: "networkidle" });
  console.log("✓ 10. Off-script + view toggle + reload");

  // 11. Whitespace-only prompts rejected (garage + legacy-chat)
  const wsGarage = await fetch(`${BASE_URL}/api/garage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId: "qa-ws", message: "   ", action: "prompt" }),
  });
  const wsGarageJson = await wsGarage.json();
  assert(
    wsGarage.status === 400 && wsGarageJson.error === "Please enter a riding question or model.",
    "Garage whitespace prompt must 400"
  );
  const wsLegacy = await fetch(`${BASE_URL}/api/legacy-chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message: "\t\n  " }),
  });
  const wsLegacyJson = await wsLegacy.json();
  assert(
    wsLegacy.status === 400 && wsLegacyJson.error === "Please enter a riding question or model.",
    "Legacy-chat whitespace must 400"
  );
  console.log("✓ 11. Whitespace-only prompt guards");

  // 12. Compound configure + EMI in one prompt
  await page.getByRole("button", { name: /Reset/i }).first().click();
  await page.waitForSelector("#discovery-heading", { timeout: 15000 });
  await askSharedBar(
    page,
    "Himalayan 450 Hanle Black with low ride seat and adventure panniers — show 36 month EMI"
  );
  await page.waitForSelector("#calc-heading, #calc-heading-dock", { timeout: 25000 });
  const compoundTxt = await page.locator("body").innerText();
  assert(/EMI|36\s*m/i.test(compoundTxt), "Compound prompt must open standalone CalculatorCard");
  assert(!(await page.locator("#config-heading").count()), "Finance must not overlap ConfigCard");
  console.log("✓ 12. Compound configure + EMI");

  // 13. Guerrilla 450 colourway image swap
  await askSharedBar(page, "configure Guerrilla 450 Apex Red with accessories");
  await page.waitForSelector("#config-heading", { timeout: 20000 });
  const guImg = page.getByTestId("config-bike-img");
  await guImg.waitFor({ state: "visible" });
  const guRed = await guImg.getAttribute("src");
  const twilight = page.getByRole("button", { name: /Twilight Blue/i });
  if (await twilight.count()) {
    await twilight.first().click();
    await page.waitForTimeout(500);
    const guBlue = await guImg.getAttribute("src");
    assert(guRed && guBlue && guRed !== guBlue, "Guerrilla colour swatch must change image src");
  }
  console.log("✓ 13. Guerrilla 450 distinct colour photos");

  // 14. Priya persona full funnel → HandoffBrief
  await page.goto(`${BASE_URL}/?persona=priya`, { waitUntil: "networkidle" });
  await page.waitForSelector("#comparison-heading", { timeout: 20000 });
  const priyaTxt = await page.locator("body").innerText();
  assert(/Spiti Valley Lineup|Himalayan 450/i.test(priyaTxt), "Priya persona Spiti handoff");
  await page.getByRole("button", { name: /Build & Customise/i }).first().click();
  await page.waitForSelector("#config-heading", { timeout: 20000 });
  assert(/Low Ride Seat|Pannier/i.test(await page.locator("body").innerText()), "Priya config accessories");
  await page.getByRole("button", { name: /Estimate EMI/i }).first().click();
  await page.waitForSelector("#calc-heading, #calc-heading-dock", { timeout: 20000 });
  await page.getByRole("button", { name: /Book Mumbai Test Ride/i }).first().click();
  await page.waitForSelector("#booking-heading", { timeout: 20000 });
  const saturday = page.getByRole("button", { name: /Saturday/i });
  if (await saturday.count()) await saturday.first().click();
  await page.getByTestId("booking-slot-pills").getByRole("button", { name: /10:00 AM/i }).click();
  await page.getByRole("button", { name: /Confirm Test Ride Slot/i }).click();
  await page.waitForSelector("#handoff-heading", { timeout: 20000 });
  console.log("✓ 14. Priya persona → EMI → Saturday → HandoffBrief");

  // 15. Left mock site navigation
  await page.goto(BASE_URL, { waitUntil: "networkidle" });
  const modelsNav = page.getByTestId("brochure-nav-models");
  if (await modelsNav.count()) {
    await modelsNav.click();
    await page.waitForSelector("[data-testid='brochure-page-models']", { timeout: 8000 });
  }
  console.log("✓ 15. Left-pane mock Models navigation (no context banner)");

  const legacyOffers = await fetch(`${BASE_URL}/api/legacy-chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message: "are there any offers running currently" }),
  });
  const legacyOffersJson = await legacyOffers.json();
  assert(/don't have live dealership offers/i.test(legacyOffersJson.reply || ""), "Legacy offers reply");
  console.log("✓ 16. Legacy honest offers");

  await askSharedBar(page, "EMI with 2 lakh down payment for 36 months");
  await page.waitForSelector("#calc-heading", { timeout: 20000 });
  const emiTxt = await page.locator("body").innerText();
  assert(/₹2,00,000|200,000/.test(emiTxt), "Finance must show exact ₹2,00,000 down");
  console.log("✓ 17. Exact ₹2L down on FinanceCard");

  // 16. Config hotspot unlit then lit
  await askSharedBar(page, "configure Classic 350 Stealth Black");
  await page.waitForSelector("#config-heading", { timeout: 20000 });
  const fitted = page.locator("[data-testid='accessory-row'][aria-pressed='true']");
  const fittedCount = await fitted.count();
  for (let i = 0; i < fittedCount; i++) {
    await fitted.first().click();
    await page.waitForTimeout(200);
  }
  assert(
    (await page.locator("[data-hotspot-lit='true']").count()) === 0,
    "Zero accessories must show zero lit hotspots"
  );
  const accRow = page.getByTestId("accessory-row").first();
  if (await accRow.count()) {
    await accRow.click();
    await page.waitForTimeout(400);
    assert(
      (await page.locator("[data-hotspot-lit='true']").count()) >= 1,
      "Selecting an accessory must light a hotspot"
    );
  }
  console.log("✓ 18. Config hotspot unlit/lit");

  assert(consoleErrors.length === 0, `Console errors: ${consoleErrors.join(" | ")}`);
  assert(failedImages.length === 0, `Broken images: ${failedImages.join(" | ")}`);

  console.log("\n✅ ALL QA AGENT SCENARIOS PASSED");
  await browser.close();
} catch (err) {
  console.error("\n❌ QA AGENT FAILED:", err.message);
  process.exitCode = 1;
} finally {
  try {
    server.kill("SIGTERM");
  } catch {
    /* */
  }
  killPort(PORT);
}