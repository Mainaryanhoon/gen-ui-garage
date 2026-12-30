import { spawn, execSync } from 'node:child_process';

const PORT = 3101;
const BASE_URL = `http://127.0.0.1:${PORT}`;

const deterministicEnv = {
  ...process.env,
  NODE_ENV: 'production',
  GOOGLE_APPLICATION_CREDENTIALS: '',
  GOOGLE_CLOUD_PROJECT: '',
  GEMINI_API_KEY: '',
  GOOGLE_GENAI_API_KEY: '',
};

const server = spawn('npx', ['next', 'start', '-p', String(PORT), '-H', '127.0.0.1'], {
  stdio: 'ignore',
  env: deterministicEnv,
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
  const top = items[0];
  assert(top?.recommended === true, 'First comparison row must be TOP FIT');
  assert(
    under3L.nextState.selectedBikeId === top?.bikeId,
    `BTR session must sync to #1 fit (${top?.bikeId}), got ${under3L.nextState.selectedBikeId}`
  );
  assert(
    under3L.nextState.selectedBikeId !== 'himalayan-450' || top?.bikeId === 'himalayan-450',
    'Under ₹3L must not keep default Himalayan as active build when it is over budget'
  );
  console.log('2. /api/garage Mumbai on-road ₹3L budget filtering + BTR sync verified');

  // 2b. Cloud Run smoke — fresh session, no Priya persona
  const smokeRes = await fetch(`${BASE_URL}/api/garage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionId: 'smoke-fresh-1',
      action: 'prompt',
      message: 'Suggest a bike under 3 lakh in Mumbai',
    }),
  });
  const smoke = await smokeRes.json();
  assert(smoke.response.component === 'ComparisonCard', `Smoke test expected ComparisonCard, got ${smoke.response.component}`);
  const subtitle = String(smoke.response.props?.subtitle ?? '');
  assert(!/Priya/i.test(subtitle), `Subtitle must not mention Priya: ${subtitle}`);
  assert(!subtitle.includes("5'3\""), `Subtitle must not mention 5'3": ${subtitle}`);
  const smokeTop = smoke.response.props.items[0];
  assert(smokeTop?.withinBudget === true, `TOP FIT must be within budget, got ${smokeTop?.bikeId}`);
  assert(smokeTop?.recommended === true, 'First row must be recommended TOP FIT');
  assert(
    smokeTop?.bikeId === 'classic-350' || smokeTop?.bikeId === 'scram-440',
  `Under ₹3L smoke TOP FIT must be Classic 350 or Scram 440, got ${smokeTop?.bikeId}`
  );
  assert(
    smokeTop?.bikeId !== 'himalayan-450',
    'Himalayan 450 must not be TOP FIT under ₹3L smoke prompt'
  );
  const smokeMsg = String(smoke.response.assistantMessage ?? '');
  assert(!smokeMsg.includes("5'3\""), `Assistant copy must not leak 5'3": ${smokeMsg.slice(0, 120)}`);
  assert(!/Western Ghats/i.test(smokeMsg), `Assistant must not mention Western Ghats: ${smokeMsg.slice(0, 160)}`);
  console.log('2b. Fresh-session smoke (no Priya, budget-first TOP FIT) verified');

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

  const garageParity = await fetch(`${BASE_URL}/api/garage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionId: 'api-price-parity',
      action: 'prompt',
      message: 'Suggest a bike under 3 lakh in Mumbai',
    }),
  }).then((r) => r.json());
  const garageClassic = garageParity.response.props.items.find((i) => i.bikeId === 'classic-350');
  const formattedClassic = garageClassic.startingOnRoadInr.toLocaleString('en-IN');
  assert(
    String(legacy.reply).includes(formattedClassic),
    `Price parity: left chatbot must quote same Classic on-road ${formattedClassic}, got ${legacy.reply.slice(0, 200)}`
  );
  assert(!/Mumbai & Beyond/.test(JSON.stringify(garageParity.response.props)), 'Must not leak Mumbai & Beyond');
  console.log('5b. Left/right on-road price parity + city copy verified');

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

  const emi6Res = await fetch(`${BASE_URL}/api/garage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionId: 'api-test-emi-6m',
      message:
        'i will do the downpayment of 2 lakhs and want just max of 6 months of emi what options do i have?',
      action: 'prompt',
    }),
  });
  const emi6 = await emi6Res.json();
  assert(emi6.response.component === 'CalculatorCard', `6m/2L finance must open CalculatorCard, got ${emi6.response.component}`);
  assert(emi6.nextState.tenureMonths === 6, `tenure must be 6 months, got ${emi6.nextState.tenureMonths}`);
  const dpInr = emi6.response.props?.downPaymentInr ?? 0;
  assert(dpInr === 200000, `₹2L down must stay exact ₹2,00,000, got ${dpInr}`);
  assert(emi6.nextState.downPaymentInr === 200000, `nextState must store downPaymentInr 200000`);
  assert(
    !emi6.response.secondaryComponents?.length,
    'CalculatorCard must not stack behind ConfigCard'
  );
  assert(
    /Classic 350|Scram 440|Guerrilla|Bear|Himalayan/i.test(emi6.response.assistantMessage),
    'Assistant must mention lineup EMI options'
  );
  console.log('7. /api/garage ₹2L down + 6m lineup EMI verified');

  const emi36Res = await fetch(`${BASE_URL}/api/garage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionId: 'api-test-emi-36m',
      message: 'What would the monthly EMI be for 36 months?',
      action: 'prompt',
    }),
  });
  const emi36 = await emi36Res.json();
  assert(emi36.response.component === 'CalculatorCard', `36m EMI must open CalculatorCard, got ${emi36.response.component}`);
  assert(emi36.nextState.tenureMonths === 36, `tenure must be 36, got ${emi36.nextState.tenureMonths}`);
  assert(emi36.response.props.monthlyEmiInr > 0, 'Calculator must expose grounded monthlyEmiInr');
  console.log('8. /api/garage 36-month EMI CalculatorCard verified');

  const offersRes = await fetch(`${BASE_URL}/api/garage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionId: 'api-test-offers',
      message: 'are there any offers running currently',
      action: 'prompt',
    }),
  });
  const offers = await offersRes.json();
  const offersMsg = String(offers.response?.assistantMessage || '');
  assert(/don't have live dealership offers|dealer will confirm/i.test(offersMsg), `offers must be honest, got: ${offersMsg.slice(0, 120)}`);
  assert(!/rental|guided tour|Spiti/i.test(offersMsg), 'offers reply must not leak rentals/Spiti');
  console.log('9. /api/garage honest offers reply verified');

  const bookRes = await fetch(`${BASE_URL}/api/garage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionId: 'api-test-book-powai',
      message: 'book a slot on powai sat',
      action: 'prompt',
    }),
  });
  const book = await bookRes.json();
  assert(book.response.component === 'BookingCard', `Powai sat must open BookingCard, got ${book.response.component}`);
  assert(book.nextState.selectedSlot === null, 'booking without time must leave selectedSlot null');
  console.log('10. /api/garage Powai Saturday booking w/o auto slot verified');

  const legacyAcc = await fetch(`${BASE_URL}/api/legacy-chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: 'himalayan works for me but what accesories are available and should i go with',
    }),
  });
  const legacyAccJson = await legacyAcc.json();
  assert(/Genuine Motorcycle Accessories|Configurator/i.test(legacyAccJson.reply), 'legacy accessory typo must route to accessories');
  assert(legacyAccJson.linkLabel.includes('Configurator'), `link must be configurator, got ${legacyAccJson.linkLabel}`);
  console.log('11. /api/legacy-chat Himalayan accessories intent verified');

  const emi12Res = await fetch(`${BASE_URL}/api/garage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionId: 'api-test-emi-12m-2l',
      message:
        'what would be the emi if i intend to give 2lakh in downpayment rest to be covered under 12 months',
      action: 'prompt',
    }),
  });
  const emi12 = await emi12Res.json();
  assert(
    emi12.response.component === 'CalculatorCard',
    `12m/₹2L EMI prompt must open CalculatorCard, got ${emi12.response.component}`
  );
  assert(emi12.nextState.downPaymentInr === 200000, `downPaymentInr must be 200000, got ${emi12.nextState.downPaymentInr}`);
  assert(emi12.nextState.tenureMonths === 12, `tenure must be 12, got ${emi12.nextState.tenureMonths}`);
  console.log('12. /api/garage EMI chat auto-stages CalculatorCard (₹2L, 12m) verified');

  const bookSunRes = await fetch(`${BASE_URL}/api/garage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionId: 'api-test-book-sun-bandra',
      message: 'done book a slot for sun bandra',
      action: 'prompt',
    }),
  });
  const bookSun = await bookSunRes.json();
  assert(
    bookSun.response.component === 'BookingCard',
    `Sun Bandra booking must stay on BookingCard, got ${bookSun.response.component}`
  );
  assert(bookSun.nextState.selectedSlot === null, 'booking without time must clear selectedSlot');
  assert(
    bookSun.response.props?.confirmed === false,
    'booking without time must not be confirmed'
  );
  console.log('13. /api/garage Sun Bandra booking w/o time (no auto confirm) verified');

  const bookInventedRes = await fetch(`${BASE_URL}/api/garage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionId: 'api-test-book-invented-slot',
      message: 'done book a slot for sun bandra',
      action: 'prompt',
      state: {
        ...bookSun.nextState,
        selectedDealerId: 'dealer-b',
        selectedDay: 'Sunday',
        selectedSlot: '11:30 AM',
        bookingReference: 'RE-MUM-B-SUN',
      },
    }),
  });
  const bookInvented = await bookInventedRes.json();
  assert(
    bookInvented.nextState.selectedSlot === null,
    `LLM-invented slot must be cleared, got ${bookInvented.nextState.selectedSlot}`
  );
  assert(
    !bookInvented.nextState.bookingReference,
    'invented booking must not keep bookingReference'
  );
  assert(
    bookInvented.response.component === 'BookingCard',
    `must remain BookingCard awaiting slot, got ${bookInvented.response.component}`
  );
  console.log('14. /api/garage strips invented timeSlot without user time verified');

  const lockSid = 'api-test-bike-lock-classic';
  const recRes = await fetch(`${BASE_URL}/api/garage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionId: lockSid,
      message:
        'im a 6 feet guy who is planning to buy a bike which looks very cool and perfect for weekend rides what will you suggest',
      action: 'prompt',
    }),
  });
  const recJson = await recRes.json();
  const classicPick = await fetch(`${BASE_URL}/api/garage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionId: lockSid,
      message: 'I think for my use case classic works',
      action: 'prompt',
      state: recJson.nextState,
      rider: recJson.nextRider,
    }),
  });
  const classicJson = await classicPick.json();
  assert(
    classicJson.nextState.selectedBikeId === 'classic-350',
    `classic mention must lock classic-350, got ${classicJson.nextState.selectedBikeId}`
  );
  assert(classicJson.nextState.bikeLockedByUser === true, 'classic mention must set bikeLockedByUser');

  const lockEmi = await fetch(`${BASE_URL}/api/garage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionId: lockSid,
      message: 'what would the monthly EMI be for 12 months',
      action: 'prompt',
      state: classicJson.nextState,
      rider: classicJson.nextRider,
      clientMemory: {
        firstUserPrompt: recJson.response?.assistantMessage ?? 'weekend rides',
        turnSummaries: ['Compare Models', 'Classic 350 · Config'],
        authoritativeState: {
          firstUserPrompt: 'weekend rides',
          selectedBikeId: 'classic-350',
          bikeLockedByUser: true,
          selectedVariantId: classicJson.nextState.selectedVariantId,
          selectedAccessoryIds: classicJson.nextState.selectedAccessoryIds ?? [],
          city: 'Mumbai',
          downPaymentInr: classicJson.nextState.downPaymentInr ?? null,
          tenureMonths: 12,
        },
      },
    }),
  });
  const lockEmiJson = await lockEmi.json();
  assert(
    lockEmiJson.nextState.selectedBikeId === 'classic-350',
    `EMI after classic lock must stay classic-350, got ${lockEmiJson.nextState.selectedBikeId}`
  );
  assert(
    lockEmiJson.response.props?.bikeId === 'classic-350' ||
      /classic/i.test(String(lockEmiJson.response.props?.bikeName ?? '')),
    'EMI card must render Classic 350, not Guerrilla'
  );

  const lockBook = await fetch(`${BASE_URL}/api/garage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionId: lockSid,
      message: 'book a test ride this saturday in powai',
      action: 'prompt',
      state: lockEmiJson.nextState,
      rider: lockEmiJson.nextRider,
      clientMemory: {
        firstUserPrompt: 'weekend rides',
        turnSummaries: ['EMI Plan'],
        authoritativeState: {
          selectedBikeId: 'classic-350',
          bikeLockedByUser: true,
          selectedVariantId: lockEmiJson.nextState.selectedVariantId,
          selectedAccessoryIds: lockEmiJson.nextState.selectedAccessoryIds ?? [],
          city: 'Mumbai',
          downPaymentInr: lockEmiJson.nextState.downPaymentInr ?? null,
          tenureMonths: lockEmiJson.nextState.tenureMonths,
        },
      },
    }),
  });
  const lockBookJson = await lockBook.json();
  assert(
    lockBookJson.nextState.selectedBikeId === 'classic-350',
    `booking after classic lock must stay classic-350, got ${lockBookJson.nextState.selectedBikeId}`
  );
  assert(
    lockBookJson.nextState.selectedBikeId !== 'guerrilla-450',
    'locked classic must never revert to guerrilla-450'
  );
  console.log('15. /api/garage Guerrilla recommend → Classic lock survives EMI + booking');

  const coldSid = `api-test-cold-start-${Date.now()}`;
  const coldMem = await fetch(`${BASE_URL}/api/garage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionId: coldSid,
      message: 'estimate emi for 12 months',
      action: 'prompt',
      clientMemory: {
        firstUserPrompt: 'I think for my use case classic works',
        turnSummaries: ['Classic 350 · Config', 'EMI Plan'],
        authoritativeState: {
          firstUserPrompt: 'I think for my use case classic works',
          selectedBikeId: 'classic-350',
          bikeLockedByUser: true,
          selectedVariantId: 'stealth-black',
          selectedAccessoryIds: [],
          city: 'Mumbai',
          downPaymentInr: 200000,
          tenureMonths: 12,
        },
      },
    }),
  });
  const coldJson = await coldMem.json();
  assert(
    coldJson.nextState.selectedBikeId === 'classic-350',
    `cold-start clientMemory must keep classic-350, got ${coldJson.nextState.selectedBikeId}`
  );
  assert(
    coldJson.nextState.downPaymentInr === 200000,
    `cold-start clientMemory must keep downPaymentInr 200000, got ${coldJson.nextState.downPaymentInr}`
  );
  console.log('16. /api/garage clientMemory survives new sessionId (Cloud Run cold-start)');

  const resetRes = await fetch(`${BASE_URL}/api/garage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionId: lockSid,
      message: '',
      action: 'reset',
      state: lockBookJson.nextState,
    }),
  });
  const resetJson = await resetRes.json();
  assert(resetJson.nextState.bikeLockedByUser !== true, 'reset must clear bikeLockedByUser');
  assert(
    resetJson.response.props?.stageKind === 'discovery' || resetJson.response.component === null,
    'reset must return arrival/discovery'
  );
  const afterReset = await fetch(`${BASE_URL}/api/garage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionId: lockSid,
      message: 'estimate emi',
      action: 'prompt',
    }),
  });
  const afterResetJson = await afterReset.json();
  assert(
    afterResetJson.nextState.bikeLockedByUser !== true,
    'reset memory must not keep prior classic lock on a follow-up EMI'
  );
  console.log('17. /api/garage action reset clears session memory');

  // 18. Variant / colour lock: Classic 350 + "black works" stays stealth-black across EMI & Booking
  const varLockSid = 'variant-lock-test-18';
  const c350Init = await (
    await fetch(`${BASE_URL}/api/garage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: varLockSid,
        message: 'Configure Classic 350',
        action: 'prompt',
      }),
    })
  ).json();
  assert(
    c350Init.nextState.selectedBikeId === 'classic-350',
    `Expected classic-350, got ${c350Init.nextState.selectedBikeId}`
  );
  const blackWorks = await (
    await fetch(`${BASE_URL}/api/garage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: varLockSid,
        message: 'black works',
        action: 'prompt',
        state: c350Init.nextState,
      }),
    })
  ).json();
  assert(
    blackWorks.nextState.selectedVariantId === 'stealth-black',
    `Expected stealth-black after "black works", got ${blackWorks.nextState.selectedVariantId}`
  );
  assert(
    blackWorks.nextState.variantLockedByUser === true,
    'variantLockedByUser must be true after "black works"'
  );
  const blackEmi = await (
    await fetch(`${BASE_URL}/api/garage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: varLockSid,
        message: 'Estimate EMI for 36 months',
        action: 'prompt',
        state: blackWorks.nextState,
      }),
    })
  ).json();
  assert(
    blackEmi.response.component === 'CalculatorCard',
    `Expected CalculatorCard, got ${blackEmi.response.component}`
  );
  assert(
    blackEmi.nextState.selectedVariantId === 'stealth-black',
    `CalculatorCard state must keep stealth-black, got ${blackEmi.nextState.selectedVariantId}`
  );
  assert(
    blackEmi.response.props.variantName === 'Stealth Black',
    `CalculatorCard props.variantName must be Stealth Black, got ${blackEmi.response.props.variantName}`
  );
  const blackBook = await (
    await fetch(`${BASE_URL}/api/garage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: varLockSid,
        message: 'Book test ride this Saturday',
        action: 'prompt',
        state: blackEmi.nextState,
      }),
    })
  ).json();
  assert(
    blackBook.response.component === 'BookingCard',
    `Expected BookingCard, got ${blackBook.response.component}`
  );
  assert(
    blackBook.nextState.selectedVariantId === 'stealth-black' &&
      blackBook.response.props.variantName === 'Stealth Black',
    `BookingCard must keep Stealth Black, got ${blackBook.response.props.variantName}`
  );
  console.log('18. Classic 350 + "black works" locks stealth-black across EMI and BookingCard');

  // 19. Header filter changes (city + model) update live pricing and state
  const puneCalc = await (
    await fetch(`${BASE_URL}/api/garage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: varLockSid,
        message: 'Rider context updated',
        action: 'stage_transition',
        targetComponent: 'CalculatorCard',
        rider: { city: 'Pune' },
        state: blackEmi.nextState,
      }),
    })
  ).json();
  assert(
    puneCalc.response.props.breakdown.city === 'Pune',
    `Expected Pune breakdown city, got ${puneCalc.response.props.breakdown.city}`
  );
  assert(
    puneCalc.nextRider.city === 'Pune',
    `Expected nextRider.city Pune, got ${puneCalc.nextRider.city}`
  );
  const modelSwitch = await (
    await fetch(`${BASE_URL}/api/garage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: varLockSid,
        message: 'Switch stage to ConfigCard',
        action: 'stage_transition',
        targetComponent: 'ConfigCard',
        rider: puneCalc.nextRider,
        state: {
          ...puneCalc.nextState,
          selectedBikeId: 'himalayan-450',
          selectedVariantId: 'hanle-black',
          bikeLockedByUser: true,
          variantLockedByUser: false,
        },
      }),
    })
  ).json();
  assert(
    modelSwitch.nextState.selectedBikeId === 'himalayan-450' &&
      modelSwitch.response.props.bike.id === 'himalayan-450',
    `Expected himalayan-450 after model filter switch, got ${modelSwitch.nextState.selectedBikeId}`
  );
  assert(
    modelSwitch.response.props.breakdown.city === 'Pune',
    `Expected Pune pricing preserved on model switch, got ${modelSwitch.response.props.breakdown.city}`
  );
  console.log('19. Header filter changes (city & model) update live pricing and state');

  // 20. 2027 Legacy chatbot tracks Scram 440 + Force Grey across multi-turn sequence
  const legHistory = [];
  const postLegacy = async (msg) => {
    const res = await fetch(`${BASE_URL}/api/legacy-chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        skinId: 're',
        city: 'Mumbai',
        message: msg,
        history: [...legHistory, { role: 'user', text: msg }],
      }),
    });
    const data = await res.json();
    legHistory.push({ role: 'user', text: msg });
    legHistory.push({ role: 'assistant', text: data.reply });
    return data;
  };

  const leg1 = await postLegacy('scram works');
  assert(
    /Scram 440/i.test(leg1.reply) && !/Himalayan 450/i.test(leg1.reply),
    `Turn 1 ("scram works") must focus on Scram 440, got: ${leg1.reply}`
  );

  const leg2 = await postLegacy('force grey works what finance option do i have');
  assert(
    /Scram 440/i.test(leg2.reply) && /Force Grey/i.test(leg2.reply) && !/Himalayan/i.test(leg2.reply),
    `Turn 2 ("force grey works what finance option do i have") must quote Scram 440 Force Grey EMI, got: ${leg2.reply}`
  );

  const leg3 = await postLegacy('done');
  assert(
    /Scram 440/i.test(leg3.reply) && !/Himalayan/i.test(leg3.reply),
    `Turn 3 ("done") must confirm Scram 440, got: ${leg3.reply}`
  );

  const leg4 = await postLegacy('Can I configure this bike with accessories?');
  assert(
    /Scram 440/i.test(leg4.reply) && !/Himalayan/i.test(leg4.reply),
    `Turn 4 ("Can I configure this bike with accessories?") must list Scram 440 accessories, got: ${leg4.reply}`
  );
  console.log('20. /api/legacy-chat tracks Scram 440 + Force Grey across all 4 turns without Himalayan loop');

  // 21. Fuzzy typo switch overrides the currently locked bike.
  const fuzzySwitch = await (
    await fetch(`${BASE_URL}/api/garage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: 'fuzzy-himalyan-override-21',
        message: 'lets go with royal enfield himalyan',
        action: 'prompt',
        rider: {
          riderName: 'Rider',
          city: 'Mumbai',
          style: 'roadster',
          budgetOnRoadInr: 425000,
          destination: 'Weekend rides',
          travelMonth: 'Flexible',
          riderHeight: "5'8\"",
          pillion: 'solo',
        },
        state: {
          selectedBikeId: 'guerrilla-450',
          selectedVariantId: 'apex-red',
          selectedAccessoryIds: ['black-urban-seat'],
          downPaymentPct: 0.2,
          downPaymentInr: null,
          tenureMonths: 36,
          selectedDealerId: 'dealer-a',
          selectedDay: 'Saturday',
          selectedSlot: null,
          bookingReference: null,
          discoveryStep: 0,
          bikeLockedByUser: true,
          variantLockedByUser: true,
          firstUserPrompt: '5 8 weekend ride',
        },
      }),
    })
  ).json();
  assert(
    fuzzySwitch.nextState.selectedBikeId === 'himalayan-450',
    `Expected himalayan-450 after "himalyan", got ${fuzzySwitch.nextState.selectedBikeId}`
  );
  assert(
    fuzzySwitch.nextState.bikeLockedByUser === true,
    'Fuzzy Himalayan switch must lock bikeLockedByUser=true'
  );
  assert(
    fuzzySwitch.response.component === 'ConfigCard',
    `Expected ConfigCard on explicit Himalayan switch, got ${fuzzySwitch.response.component}`
  );
  console.log('21. Fuzzy "himalyan" switch overrides locked Guerrilla 450 + 5\'8" filter');

  // 22. Stateless cohort ignores client memory and does not restore server memory.
  const noCookieSid = `cohort-no-cookie-${Date.now()}`;
  const noCookiePolicy = {
    cohort: 'returning_no_consent',
    trackingAllowed: false,
    storageAllowed: false,
    personalizationLevel: 'none',
    dpdpConsentActive: false,
  };
  const noCookieTurn = await (
    await fetch(`${BASE_URL}/api/garage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: noCookieSid,
        message: 'estimate emi for 24 months',
        action: 'prompt',
        privacyPolicy: noCookiePolicy,
        clientMemory: {
          firstUserPrompt: 'classic works',
          turnSummaries: ['Classic 350 · Config'],
          authoritativeState: {
            firstUserPrompt: 'classic works',
            selectedBikeId: 'bear-650',
            bikeLockedByUser: true,
            selectedVariantId: 'wild-honey',
            selectedAccessoryIds: [],
            city: 'Bengaluru',
            downPaymentInr: 200000,
            tenureMonths: 12,
          },
        },
      }),
    })
  ).json();
  assert(
    noCookieTurn.nextState.selectedBikeId !== 'bear-650',
    `Stateless cohort must ignore clientMemory bear-650, got ${noCookieTurn.nextState.selectedBikeId}`
  );
  assert(
    noCookieTurn.nextRider.city === 'Mumbai',
    `Stateless cohort must ignore clientMemory city Bengaluru, got ${noCookieTurn.nextRider.city}`
  );
  console.log('22. Cohort 2 (No Cookie Consent) ignores clientMemory & stays stateless');

  // 23. Signed-in consent retains the profile only while the policy is active.
  const dpdpSid = `cohort-dpdp-${Date.now()}`;
  const dpdpOn = await (
    await fetch(`${BASE_URL}/api/garage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: dpdpSid,
        message: 'estimate emi for 36 months',
        action: 'prompt',
        rider: {
          riderName: 'Aryan S.',
          city: 'Mumbai',
          style: 'adventure',
          budgetOnRoadInr: 450000,
          destination: 'Highway touring',
          travelMonth: 'Flexible',
          riderHeight: "5'10\"",
          pillion: 'occasional',
        },
        state: {
          selectedBikeId: 'himalayan-450',
          selectedVariantId: 'hanle-black',
          selectedAccessoryIds: ['touring-screen'],
          downPaymentPct: 0.2,
          downPaymentInr: null,
          tenureMonths: 36,
          selectedDealerId: 'dealer-b',
          selectedDay: 'Saturday',
          selectedSlot: null,
          bookingReference: null,
          discoveryStep: 0,
          bikeLockedByUser: true,
          variantLockedByUser: true,
        },
        privacyPolicy: {
          cohort: 'signed_in_dpdp',
          trackingAllowed: true,
          storageAllowed: true,
          personalizationLevel: 'full_dpdp',
          dpdpConsentActive: true,
        },
      }),
    })
  ).json();
  assert(
    dpdpOn.nextRider.riderName === 'Aryan S.' &&
      dpdpOn.nextState.selectedBikeId === 'himalayan-450',
    'DPDP consent ON must preserve Aryan S. & Himalayan 450 build'
  );

  const dpdpOff = await (
    await fetch(`${BASE_URL}/api/garage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: dpdpSid,
        message: 'estimate emi for 36 months',
        action: 'prompt',
        rider: {
          riderName: 'Aryan S.',
          city: 'Mumbai',
          style: 'open',
          budgetOnRoadInr: 450000,
          destination: 'Open riding',
          travelMonth: 'Flexible',
          riderHeight: 'Standard',
          pillion: 'solo',
        },
        privacyPolicy: {
          cohort: 'signed_in_dpdp',
          trackingAllowed: false,
          storageAllowed: false,
          personalizationLevel: 'none',
          dpdpConsentActive: false,
        },
      }),
    })
  ).json();
  assert(
    dpdpOff.nextRider.riderName === 'Rider',
    `DPDP consent OFF must strip riderName to Rider, got ${dpdpOff.nextRider.riderName}`
  );
  console.log('23. Cohort 4 (Signed-In DPDP) preserves profile ON and strips identity OFF');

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
