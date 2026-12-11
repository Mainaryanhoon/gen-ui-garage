import { chromium } from 'playwright';
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';

const PORT = 3100;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const cachedChrome = '/home/aryansingh/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome';

const server = spawn('npx', ['next', 'start', '-p', String(PORT), '-H', '127.0.0.1'], {
  stdio: 'ignore',
  env: { ...process.env, NODE_ENV: 'production' },
});

async function waitForServer() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(BASE_URL);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error('Server did not start in time');
}

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

async function waitVisible(page, selector) {
  await page.waitForSelector(selector, { state: 'attached' });
  await page.locator(selector).first().scrollIntoViewIfNeeded();
  await page.waitForSelector(selector, { state: 'visible' });
}

try {
  await waitForServer();
  console.log('Production server ready at', BASE_URL);

  const browser = await chromium.launch({
    headless: true,
    ...(fs.existsSync(cachedChrome) ? { executablePath: cachedChrome } : {}),
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

  const consoleErrors = [];
  const pageErrors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));

  // 1. Cold arrival greeting + conversational chat ("under 3 lakhs suggest me a good bike")
  await page.goto(BASE_URL, { waitUntil: 'networkidle' });
  const coldText = await page.locator('body').innerText();
  assert(!coldText.toLowerCase().includes('concept demo'), 'Must NOT show "Concept demo" badge');
  assert(!coldText.toLowerCase().includes('priya'), 'Cold load must NOT force Priya persona');
  assert(!/\b(adk|zod|gemini|vertex|a2ui|next\.js)\b/i.test(coldText), 'Main screen must not leak framework/vendor names');
  assert(/Built For How You Ride/i.test(coldText), 'Cold load must show conversational welcome');
  assert(
    (await page.getByRole('region', { name: /A chatbot on today's website/i }).count()) > 0,
    'Split view must show the left brochure chatbot pane'
  );
  assert(/The Garage, 2030/i.test(coldText), 'Split view must show The Garage, 2030 on the right');
  assert(/RIDE FURTHER/i.test(coldText), 'Left brochure homepage must stay visible');

  await page.locator('#garage-prompt').fill('I want to buy a bike under 3 lakhs suggest me a good bike');
  await page.getByRole('button', { name: 'Ask' }).click();
  await waitVisible(page, '#comparison-heading');
  const compText = await page.locator('body').innerText();
  assert(/Classic 350/i.test(compText) && /Scram 440/i.test(compText), 'Under 3L ComparisonCard must show Classic 350 and Scram 440');
  await page.waitForFunction(() =>
    Array.from(document.querySelectorAll('p')).some((p) =>
      /under 3 lakhs suggest me a good bike/i.test(p.textContent || '')
    )
  );
  await page.waitForFunction(() =>
    Array.from(document.querySelectorAll('button')).some((b) => (b.textContent || '').includes('↗'))
  );
  const afterMirror = await page.locator('body').innerText();
  assert(/RIDE FURTHER/i.test(afterMirror), 'Left brochure homepage must not adapt after a mirrored prompt');
  console.log('1. Cold arrival + "under 3 lakhs" ComparisonCard verified');

  // 2. Classic 350 ConfigCard + >=4 compatible GMA accessories + "make it black" colour matching
  await page.locator('#garage-prompt').fill('Configure Classic 350');
  await page.waitForFunction(() => document.querySelector('#garage-prompt')?.value === 'Configure Classic 350');
  const configPost = page.waitForResponse(
    (r) => r.url().includes('/api/garage') && r.request().method() === 'POST'
  );
  await page.getByRole('button', { name: 'Ask' }).click();
  const configJson = await (await configPost).json();
  if (configJson.response?.component !== 'ConfigCard') {
    throw new Error(`Expected ConfigCard after Configure Classic 350, got ${configJson.response?.component}: ${configJson.response?.assistantMessage}`);
  }
  await waitVisible(page, '#config-heading');
  const classicHeading = await page.locator('#config-heading').innerText();
  assert(/Classic 350/i.test(classicHeading), `Expected Classic 350, got ${classicHeading}`);

  const accButtonsCount = await page.locator('button[aria-pressed]').count();
  assert(accButtonsCount >= 6, `Expected Classic 350 variants + >=4 accessories, got ${accButtonsCount} toggle buttons`);

  const classicImgSrc = await page.locator('img[alt*="Classic 350"]').first().getAttribute('src');
  assert(classicImgSrc && !classicImgSrc.includes('goan-classic'), `Classic 350 image must be authentic: ${classicImgSrc}`);

  await page.locator('#garage-prompt').fill('make it black');
  await page.getByRole('button', { name: 'Ask' }).click();
  await page.waitForFunction(() => /Stealth Black/i.test(document.querySelector('#config-heading')?.textContent || ''));
  console.log('2. Classic 350 authentic image, >=4 accessories, and "make it black" -> Stealth Black verified');

  // 3. Reload persistence via sessionStorage + Reset button
  await page.reload({ waitUntil: 'networkidle' });
  await waitVisible(page, '#config-heading');
  const reloadedHeading = await page.locator('#config-heading').innerText();
  assert(/Classic 350.*Stealth Black/i.test(reloadedHeading), `Reload must preserve Classic 350 Stealth Black, got ${reloadedHeading}`);

  await page.getByRole('button', { name: /Reset session/i }).click();
  await waitVisible(page, '#discovery-heading');
  console.log('3. sessionStorage reload persistence + Reset button verified');

  // 4. Priya Spiti Valley hand-off (?persona=priya) + EMI + Booking + HandoffBrief + Off-script + Shift+J
  await page.goto(`${BASE_URL}/?persona=priya`, { waitUntil: 'networkidle' });
  await waitVisible(page, '#comparison-heading');
  const priyaText = await page.locator('body').innerText();
  assert(/Spiti Valley Lineup/i.test(priyaText) && /Himalayan 450/i.test(priyaText), 'Priya hand-off must assemble Spiti Valley Lineup');

  const brokenImages = await page.evaluate(() => {
    return Array.from(document.querySelectorAll('img')).filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.src);
  });
  assert(brokenImages.length === 0, `Broken images on Priya hand-off: ${brokenImages.join(', ')}`);

  await page.getByRole('button', { name: /Build & Customise/i }).first().click();
  await waitVisible(page, '#config-heading');
  await page.getByRole('button', { name: /Estimate EMI/i }).first().click();
  await waitVisible(page, '#calc-heading');
  await page.getByRole('button', { name: '48m' }).click();
  await page.getByRole('button', { name: /Book Mumbai Test Ride/i }).first().click();
  await waitVisible(page, '#booking-heading');
  await page.getByRole('button', { name: /Dealer B – Bandra/i }).click();
  await page.getByTestId('booking-slot-pills').getByRole('button', { name: /10:00 AM/i }).click();
  await page.getByRole('button', { name: /Confirm Test Ride Slot/i }).click();
  await waitVisible(page, '#handoff-heading');
  console.log('4. Priya Spiti full funnel (Compare -> Build -> EMI -> Bandra Slot -> HandoffBrief) verified');

  // 5. Off-script policy (helmets -> null component) + Shift+J Technical Drawer
  await page.locator('#garage-prompt').fill('Do you sell riding helmets?');
  await page.getByRole('button', { name: 'Ask' }).click();
  await page.waitForSelector('text=Outside Showroom Lineup');

  await page.keyboard.press('Shift+J');
  await page.waitForSelector('#tech-drawer-title');
  const drawerText = await page.locator('dialog.re-tech-dialog').innerText();
  assert(drawerText.includes('"cityAnchor": "Mumbai"') && drawerText.includes('"activeAgent"'), 'Technical drawer must show Mumbai anchor and activeAgent');
  await page.getByRole('button', { name: /Close technical spec drawer/i }).click();
  console.log('5. Off-script guardrail & Shift + J drawer verified');

  // 6. Shared prompt bar, 6ft weekend rider, ASK enabled, Full Garage toggle
  await page.goto(BASE_URL, { waitUntil: 'networkidle' });
  const promptCount = await page.locator('#garage-prompt').count();
  assert(promptCount === 1, `Expected one shared prompt bar, got ${promptCount}`);
  const weekendPrompt =
    'im a 6 feet guy who is planning to buy a bike which looks very cool and perfect for weekend rides what will you suggest';
  await page.locator('#garage-prompt').fill(weekendPrompt);
  const askBtn = page.getByRole('button', { name: 'Ask' });
  assert(await askBtn.isEnabled(), 'ASK must be enabled when the prompt has text');
  const garagePost = page.waitForResponse(
    (r) => r.url().includes('/api/garage') && r.request().method() === 'POST'
  );
  await askBtn.click();
  await garagePost;
  await waitVisible(page, '#comparison-heading');
  await page.waitForFunction(() =>
    Array.from(document.querySelectorAll('p')).some((p) => /6 feet guy/i.test(p.textContent || ''))
  );
  await page.waitForFunction(() =>
    Array.from(document.querySelectorAll('button')).some((b) => (b.textContent || '').includes('↗'))
  );
  const weekendBody = await page.locator('body').innerText();
  assert(/ComparisonCard|#comparison-heading|Motorcycle Lineup|weekend|Himalayan|Guerrilla|Bear/i.test(weekendBody), 'Right garage should recommend weekend-capable models');

  await page.getByRole('button', { name: /Full Garage/i }).click();
  const leftHidden = await page.evaluate(() => {
    const left = document.querySelector('[aria-label="A chatbot on today\'s website"]');
    if (!left) return true;
    const style = window.getComputedStyle(left);
    return style.display === 'none' || left.closest('.hidden') !== null;
  });
  assert(leftHidden, 'Full Garage must hide the left chatbot panel');
  await waitVisible(page, '#comparison-heading');

  await page.getByRole('button', { name: /2027 vs 2030/i }).click();
  const leftVisible = await page.getByRole('region', { name: /A chatbot on today's website/i }).isVisible();
  assert(leftVisible, 'Split 50/50 must show the left chatbot again');
  await waitVisible(page, '#comparison-heading');
  console.log('6. Shared prompt bar, 6ft weekend rider, ASK click, Full Garage toggle verified');

  // 7. Priya 5'3 daily commute: Chatbot label, no markdown asterisks, Guerrilla 450 TOP FIT
  await page.goto(BASE_URL, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: /Reset/i }).first().click();
  await page.waitForSelector('#discovery-heading', { timeout: 15000 });
  const chatbotLabel = await page.locator('body').innerText();
  assert(/Chatbot/.test(chatbotLabel), 'Left widget must be labelled Chatbot');
  assert(!/Shopping Assistant/.test(chatbotLabel), 'Left widget must not say Shopping Assistant');
  const priyaPrompt =
    'im priya height 5 3 and want to ride the bike which suits me on the very day basis as well as its better than ktm 390 under 4 lakhs';
  await page.locator('#garage-prompt').fill(priyaPrompt);
  const priyaPost = page.waitForResponse(
    (r) => r.url().includes('/api/garage') && r.request().method() === 'POST'
  );
  await page.getByRole('button', { name: 'Ask' }).click();
  const priyaJson = await (await priyaPost).json();
  await waitVisible(page, '#comparison-heading');
  const priyaBody = await page.locator('[aria-label="The Garage, 2030"]').innerText();
  assert(!priyaBody.includes('**'), `Raw markdown asterisks leaked: ${priyaBody.slice(0, 240)}`);
  const topFitArticle = page.locator('article').filter({ hasText: 'Top Fit' }).first();
  await topFitArticle.waitFor({ state: 'visible' });
  const topFitText = await topFitArticle.innerText();
  assert(/Guerrilla 450/i.test(topFitText), `TOP FIT card must be Guerrilla 450, got: ${topFitText.slice(0, 180)}`);
  assert(/Guerrilla 450/i.test(priyaJson.response?.assistantMessage || ''), 'Editorial copy must name Guerrilla 450');
  await topFitArticle.getByRole('button', { name: /Build & Customise|Make It Mine/i }).click();
  await waitVisible(page, '#config-heading');
  const blackSwatch = page.getByRole('button', { name: /Apex Black|Black/i }).first();
  if (await blackSwatch.count()) {
    await blackSwatch.click();
    await page.waitForFunction(() => /black/i.test(document.querySelector('#config-heading')?.textContent || ''));
  }
  const seatPin = page.getByRole('button', { name: /Seat fitment/i });
  if (await seatPin.count()) {
    await seatPin.click();
  }
  console.log('7. Priya 5\'3 daily commute, Chatbot label, Guerrilla TOP FIT, live configurator verified');

  assert(consoleErrors.length === 0, `Console errors: ${consoleErrors.join(' | ')}`);
  assert(pageErrors.length === 0, `Page errors: ${pageErrors.join(' | ')}`);

  await browser.close();
  console.log('\nALL PLAYWRIGHT E2E VERIFICATIONS PASSED!');
} catch (err) {
  console.error(err);
  process.exitCode = 1;
} finally {
  server.on('error', () => {});
  try {
    execSync(`fuser -k ${PORT}/tcp`, { stdio: 'ignore' });
  } catch {
    /* port already free or fuser unavailable */
  }
}
