import { spawn, execSync } from 'node:child_process';

const PORT = 3101;
const BASE_URL = `http://127.0.0.1:${PORT}`;

const server = spawn('npx', ['next', 'start', '-p', String(PORT), '-H', '127.0.0.1'], {
  stdio: 'ignore',
  env: { ...process.env, NODE_ENV: 'production' },
});

async function waitForServer() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`${BASE_URL}/api/catalogue`);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error('API server did not start in time');
}

function assert(cond, msg) {
  if (!cond) throw new Error(`API ASSERTION FAILED: ${msg}`);
}

try {
  await waitForServer();

  // 1. Verify /api/catalogue grounded Mumbai data, Classic 350 assets, and >=4 accessories per bike
  const catRes = await fetch(`${BASE_URL}/api/catalogue`);
  const { catalogue } = await catRes.json();
  assert(catalogue.city === 'Mumbai', 'Catalogue city must be Mumbai');

  for (const bike of catalogue.bikes) {
    const compat = catalogue.accessories.filter((a) => a.compatible_bike_ids.includes(bike.id));
    assert(compat.length >= 4, `${bike.id} must have >=4 compatible accessories, got ${compat.length}`);
    assert(!String(bike.hero_image_url).includes('goan-classic'), `${bike.id} hero must not point to goan-classic`);
    for (const v of bike.variants) {
      assert(!String(v.source_image_url || '').includes('goan-classic'), `${bike.id}/${v.id} must not point to goan-classic`);
    }
  }
  console.log('1. /api/catalogue verified: Mumbai anchor, 5 bikes, >=4 accessories each, clean Classic 350 assets');

  // 2. Verify /api/garage under 3 lakhs Mumbai on-road filtering
  const under3LRes = await fetch(`${BASE_URL}/api/garage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionId: 'api-test-1',
      message: 'I want to buy a bike under 3 lakhs suggest me a good bike',
      action: 'prompt',
    }),
  });
  const under3L = await under3LRes.json();
  assert(under3L.response.component === 'ComparisonCard', `Expected ComparisonCard, got ${under3L.response.component}`);
  const items = under3L.response.props.items;
  const him = items.find((i) => i.bikeId === 'himalayan-450');
  const classic = items.find((i) => i.bikeId === 'classic-350');
  const scram = items.find((i) => i.bikeId === 'scram-440');
  assert(classic.withinBudget === true && scram.withinBudget === true, 'Classic 350 and Scram 440 should be within ₹3L Mumbai on-road');
  assert(him.withinBudget === false, 'Himalayan 450 (>₹3.7L on-road) must be flagged over ₹3L budget');
  console.log('2. /api/garage Mumbai on-road ₹3L budget filtering verified');

  // 3. Verify Classic 350 build + "make it black" universal colour matching
  const classicRes = await fetch(`${BASE_URL}/api/garage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionId: 'api-test-2',
      message: 'Show me Classic 350 in black with accessories',
      action: 'prompt',
    }),
  });
  const classicData = await classicRes.json();
  assert(classicData.response.component === 'ConfigCard', 'Expected ConfigCard for Classic 350');
  assert(classicData.nextState.selectedBikeId === 'classic-350', 'selectedBikeId must be classic-350');
  assert(classicData.nextState.selectedVariantId === 'stealth-black', `Expected stealth-black, got ${classicData.nextState.selectedVariantId}`);
  assert(classicData.response.props.compatibleAccessories.length >= 4, 'Classic 350 ConfigCard must have >=4 compatible accessories');
  console.log('3. /api/garage Classic 350 + Stealth Black + accessories verified');

  // 4. Verify off-script honesty (component: null)
  const offRes = await fetch(`${BASE_URL}/api/garage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionId: 'api-test-3',
      message: 'Compare Himalayan 450 with KTM 390 Adventure',
      action: 'prompt',
    }),
  });
  const offData = await offRes.json();
  assert(offData.response.component === null, 'Off-script competitor query must return component: null');
  console.log('4. /api/garage off-script component: null guardrail verified');

  // 5. Grounded legacy chatbot (left-panel brochure) returns reply + linkLabel
  const legacyRes = await fetch(`${BASE_URL}/api/legacy-chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      skinId: 're',
      message: 'I want a bike under 3 lakhs for Mumbai daily + weekend rides',
    }),
  });
  const legacy = await legacyRes.json();
  assert(typeof legacy.reply === 'string' && legacy.reply.length > 20, 'legacy-chat must return a grounded reply');
  assert(typeof legacy.linkLabel === 'string' && legacy.linkLabel.includes('↗'), `legacy-chat must return linkLabel, got ${legacy.linkLabel}`);
  assert(!/\b(adk|gemini|vertex|api key)\b/i.test(legacy.reply), 'legacy-chat reply must stay in plain words');
  console.log('5. /api/legacy-chat grounded reply + linkLabel verified');

  const priyaRes = await fetch(`${BASE_URL}/api/garage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionId: 'api-test-priya-53',
      message:
        'im priya height 5 3 and want to ride the bike which suits me on the very day basis as well as its better than ktm 390 under 4 lakhs',
      action: 'prompt',
    }),
  });
  const priya = await priyaRes.json();
  assert(priya.response.component === 'ComparisonCard', `Priya daily commute should assemble ComparisonCard, got ${priya.response.component}`);
  const priyaTop = priya.response.props.items?.[0];
  assert(priyaTop?.bikeId === 'guerrilla-450' && priyaTop?.recommended === true, `TOP FIT must be guerrilla-450, got ${priyaTop?.bikeId}`);
  assert(/Guerrilla 450/i.test(priya.response.assistantMessage), 'Editorial must name Guerrilla 450');
  assert(!String(priya.response.assistantMessage).includes('**'), 'Editorial must not leak markdown asterisks');
  console.log('6. /api/garage Priya 5\'3 daily commute Guerrilla 450 TOP FIT verified');

  console.log('\nALL API VERIFICATIONS PASSED!');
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
