import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const SKINS_DIR = path.join(ROOT, 'skins/re');
const PUBLIC_ACC_DIR = path.join(ROOT, 'public/skins/re/accessories');
fs.mkdirSync(SKINS_DIR, { recursive: true });
fs.mkdirSync(PUBLIC_ACC_DIR, { recursive: true });

const raw = JSON.parse(fs.readFileSync('/tmp/scraped-re-raw.json', 'utf8'));

// Download the 3 additional scraped seat/screen images from RE GMA
const EXTRA_GMA = [
  {
    id: 'low-ride-seat',
    sku: '1990376',
    name: 'Low Ride Seat (805mm)',
    price_inr: 3130,
    compatible_bike_ids: ['himalayan-450'],
    functional_tags: ['ergonomics_short_rider'],
    source_img: 'https://www.royalenfield.com/content/dam/royal-enfield/india/accessories/product-images/himalayan-750/1990376/1990376-low-ride-seat.jpg',
  },
  {
    id: 'touring-screen',
    sku: '1990479',
    name: 'Adventure Touring Screen',
    price_inr: 4650,
    compatible_bike_ids: ['himalayan-450', 'scram-440'],
    functional_tags: ['luggage_touring'],
    source_img: 'https://www.royalenfield.com/content/dam/royal-enfield/india/accessories/product-images/1990479/1990479_640x500-01.jpg',
  },
  {
    id: 'touring-passenger-seat',
    sku: '1990355',
    name: 'Touring Passenger Seat',
    price_inr: 3680,
    compatible_bike_ids: ['himalayan-450', 'scram-440', 'bear-650'],
    functional_tags: ['pillion_comfort'],
    source_img: 'https://www.royalenfield.com/content/dam/royal-enfield/india/accessories/product-images/himalayan-750/1990355/1990355-touring-passenger-seat.jpg',
  },
];

const cachedChrome = '/home/aryansingh/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome';
const browser = await chromium.launch({
  headless: true,
  ...(fs.existsSync(cachedChrome) ? { executablePath: cachedChrome } : {}),
});
const context = await browser.newContext({ userAgent: 'Mozilla/5.0' });

for (const item of EXTRA_GMA) {
  const dest = path.join(PUBLIC_ACC_DIR, `${item.id}.jpg`);
  try {
    const resp = await context.request.get(item.source_img, {
      headers: { Referer: 'https://www.royalenfield.com/in/en/gma/' },
      timeout: 15000,
    });
    if (resp.ok()) {
      fs.writeFileSync(dest, await resp.body());
      item.image_url = `/skins/re/accessories/${item.id}.jpg`;
    }
  } catch {}
}
await browser.close();

// Curate accessories list: prioritize key adventure/touring/ergonomics/protection items + other real scraped items
const curatedIds = [
  'black-adventure-panniers',
  'silver-adventure-panniers',
  'black-adventure-pannier-rails',
  'rally-rackless-soft-panniers',
  'black-adventure-top-box',
  'adventure-tank-bag',
  'black-rally-hand-guards',
  'black-large-engine-guards',
  'black-compact-engine-guards',
  'black-radiator-guard',
  'tinted-tall-flyscreen',
  'black-urban-seat',
];

const mergedAccessories = [
  ...EXTRA_GMA.map(({ source_img: _sourceImg, ...rest }) => rest),
  ...raw.accessories
    .filter((a) => curatedIds.includes(a.id))
    .map((a) => ({
      ...a,
      // Also allow compatible touring screen / handguards on scram-440 where applicable
      compatible_bike_ids:
        a.id === 'black-rally-hand-guards'
          ? Array.from(new Set([...a.compatible_bike_ids, 'scram-440']))
          : a.compatible_bike_ids,
    })),
];

// Deterministic Mumbai on-road calculation helper
const mumbaiOnRoadRules = {
  city: 'Mumbai',
  state: 'Maharashtra',
  rtoRate: 0.12,
  insuranceEstimate: 24500,
  handlingFee: 2500,
};

function computeMumbaiOnRoad(exShowroom, accessoriesTotal = 0) {
  const rto = Math.round(exShowroom * mumbaiOnRoadRules.rtoRate);
  return {
    exShowroom,
    rto,
    insurance: mumbaiOnRoadRules.insuranceEstimate,
    handling: mumbaiOnRoadRules.handlingFee,
    accessoriesTotal,
    totalOnRoad: exShowroom + rto + mumbaiOnRoadRules.insuranceEstimate + mumbaiOnRoadRules.handlingFee + accessoriesTotal,
  };
}

// Compute Priya's arrival build deterministically:
// Himalayan 450 Hanle Black + Low Ride Seat (805mm) + Adventure Touring Screen + Black Rally Hand Guards + Black Large Engine Guards
const himalayan = raw.bikes.find((b) => b.id === 'himalayan-450');
const hanleBlack = himalayan.variants.find((v) => v.id === 'hanle-black') || himalayan.variants[0];
const starterAccessoryIds = ['low-ride-seat', 'touring-screen', 'black-rally-hand-guards', 'black-large-engine-guards'];
const starterAccTotal = starterAccessoryIds.reduce((sum, id) => {
  const found = mergedAccessories.find((a) => a.id === id);
  return sum + (found ? found.price_inr : 0);
}, 0);

const priyaBuildBreakdown = computeMumbaiOnRoad(hanleBlack.ex_showroom_inr, starterAccTotal);
// Set Priya's hand-off budget ~₹20,000 above her configured Himalayan 450 Mumbai on-road price, rounded nicely to nearest ₹5,000
const priyaBudget = Math.ceil((priyaBuildBreakdown.totalOnRoad + 18000) / 5000) * 5000;

console.log('Priya configured Himalayan 450 Mumbai on-road breakdown:', priyaBuildBreakdown);
console.log('Priya arrival budget (with ~18-20k headroom):', priyaBudget);

const catalogue = {
  skinId: 're',
  city: 'Mumbai',
  currency: 'INR',
  disclaimer: 'Concept demo',
  scrapedAt: new Date().toISOString().slice(0, 10),
  sourceUrl: 'https://www.royalenfield.com/in/en/home/',
  onRoadRules: mumbaiOnRoadRules,
  cityRulesByCity: {
    Mumbai: mumbaiOnRoadRules,
  },
  financeRules: {
    defaultInterestRateApr: 9.5,
    minDownPaymentPct: 0.1,
    maxDownPaymentPct: 0.85,
    defaultDownPaymentPct: 0.2,
    defaultTenureMonths: 36,
    allowedTenuresMonths: [6, 12, 24, 36, 48, 60],
  },
  demoPreset: {
    riderName: 'Priya',
    city: 'Mumbai',
    style: 'adventure',
    budgetOnRoadInr: priyaBudget,
    destination: 'Spiti Valley',
    travelMonth: 'June',
    riderHeight: "5'3\"",
    pillion: 'occasional',
    defaultBikeId: 'himalayan-450',
    defaultVariantId: hanleBlack.id,
    defaultAccessoryIds: starterAccessoryIds,
    calculatedBuildOnRoadInr: priyaBuildBreakdown.totalOnRoad,
  },
  bikes: raw.bikes,
  accessories: mergedAccessories,
  dealers: [
    {
      id: 'dealer-a',
      name: 'Dealer A – Andheri',
      city: 'Mumbai',
      area: 'Andheri West',
      slots: {
        Saturday: ['10:00 AM', '12:00 PM', '3:00 PM', '5:00 PM'],
        Sunday: ['11:00 AM', '2:30 PM', '4:30 PM'],
      },
    },
    {
      id: 'dealer-b',
      name: 'Dealer B – Bandra',
      city: 'Mumbai',
      area: 'Bandra West',
      slots: {
        Saturday: ['10:30 AM', '1:00 PM', '4:00 PM'],
        Sunday: ['11:30 AM', '3:30 PM'],
      },
    },
    {
      id: 'dealer-c',
      name: 'Dealer C – Lower Parel',
      city: 'Mumbai',
      area: 'Lower Parel',
      slots: {
        Saturday: ['11:00 AM', '2:00 PM', '4:30 PM'],
        Sunday: ['12:00 PM', '4:00 PM'],
      },
    },
    {
      id: 'dealer-d',
      name: 'Dealer D – Powai',
      city: 'Mumbai',
      area: 'Powai',
      slots: {
        Saturday: ['10:00 AM', '1:30 PM', '3:30 PM', '5:30 PM'],
        Sunday: ['10:30 AM', '3:00 PM'],
      },
    },
  ],
  offScriptPolicies: [
    {
      topic: 'apparel_helmets',
      keywords: ['helmet', 'jacket', 'gloves', 'boots', 'riding gear', 'apparel', 'armour'],
      reply:
        "Riding gear, helmets, and apparel aren't loaded into this concept demo yet. You can continue configuring your motorcycle build, comparing Mumbai on-road pricing, or reserving a weekend test ride right here.",
    },
    {
      topic: 'rentals_tours',
      keywords: ['rent', 'rental', 'hire', 'guided tour', 'tour package', 'leh tour', 'spiti tour'],
      reply:
        "Motorcycle rentals and guided tour packages aren't part of this demo flow. I can help you compare eligible motorcycles for Spiti, fit the 805mm low seat and luggage, estimate EMI, or book a Mumbai test ride.",
    },
    {
      topic: 'service_rsa',
      keywords: ['service', 'rsa', 'roadside assistance', 'oil change', 'warranty claim', 'spare parts'],
      reply:
        "Service schedules and roadside assistance bookings aren't connected in this demo. Let me know if you'd like to adjust your motorcycle configuration, check EMI, or lock a weekend slot in Mumbai.",
    },
    {
      topic: 'competitors_ev',
      keywords: ['ktm', 'triumph', 'bmw', 'harley', 'bajaj', 'honda', 'yamaha', 'tvs', 'electric', 'ev', 'flying flea'],
      reply:
        'This concept demo only covers motorcycles currently loaded in the Mumbai catalogue and cannot compare external brands or unannounced electric models. I can compare Himalayan 450, Scram 440, Guerrilla 450, Bear 650, or Classic 350 for your ride.',
    },
  ],
};

fs.writeFileSync(path.join(SKINS_DIR, 'catalogue.json'), JSON.stringify(catalogue, null, 2));

const theme = {
  skinId: 're',
  brandName: 'Royal Enfield',
  experienceTitle: 'The Garage',
  badgeText: 'Concept demo',
  cityLabel: 'Mumbai',
  colors: {
    bgPrimary: '#0c0c0c',
    bgSurface: '#141414',
    bgElevated: '#1b1b1b',
    borderSubtle: '#2a2a2a',
    borderStrong: '#3f3f46',
    accentPrimary: '#da291c',
    accentSecondary: '#d4af37',
    textPrimary: '#f5f5f5',
    textMuted: '#a3a3a3',
    statusEligible: '#22c55e',
    statusWarning: '#f59e0b',
  },
  typography: {
    displayClass: 'font-display uppercase tracking-wider',
    bodyClass: 'font-sans',
  },
  copy: {
    composerPlaceholder: 'Ask about seat height, Spiti setup, EMI, or Saturday slots in Mumbai...',
    emptyPromptHint: 'Choose an action below or type any build request.',
    bookCta: 'Reserve Weekend Slot',
    configureCta: 'Configure Build',
    financeCta: 'Calculate EMI',
    compareCta: 'Compare Eligible Bikes',
  },
};

fs.writeFileSync(path.join(SKINS_DIR, 'theme.json'), JSON.stringify(theme, null, 2));

console.log('Successfully generated skins/re/catalogue.json and skins/re/theme.json!');
