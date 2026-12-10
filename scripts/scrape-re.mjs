import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const PUBLIC_BIKES_DIR = path.join(ROOT, 'public/skins/re/bikes');
const PUBLIC_ACC_DIR = path.join(ROOT, 'public/skins/re/accessories');
const SKINS_DIR = path.join(ROOT, 'skins/re');

fs.mkdirSync(PUBLIC_BIKES_DIR, { recursive: true });
fs.mkdirSync(PUBLIC_ACC_DIR, { recursive: true });
fs.mkdirSync(SKINS_DIR, { recursive: true });

const COLOR_HEX_MAP = {
  'hanle black': '#1c1d21',
  'mana black': '#151618',
  'kaza brown': '#8b7355',
  'kamet white': '#e5e7eb',
  'slate poppy blue': '#3b6ea5',
  'slate himalayan salt': '#64748b',
  'trail blue': '#2563eb',
  'force grey': '#52525b',
  'force teal': '#0f766e',
  'force blue': '#1d4ed8',
  'blazing black': '#18181b',
  'fireball yellow': '#eab308',
  'broadwalk white': '#f3f4f6',
  'boardwalk white': '#f3f4f6',
  'petrol green': '#166534',
  'wild honey': '#d97706',
  'golden shadow': '#a16207',
  'two four nine': '#b91c1c',
  'smoke silver': '#9ca3af',
  'playa black': '#1f2937',
  'yellow ribbon': '#ca8a04',
  'brava blue': '#2563eb',
  'peix bronze': '#78553a',
  'gold dip': '#b45309',
  'emerald': '#047857',
  'jodhpur blue': '#1e40af',
  'madras red': '#b91c1c',
  'medallion bronze': '#854d0e',
  'commando sand': '#a89070',
  'stealth black': '#111827',
  'halcyon green': '#15803d',
  'signals marsh grey': '#4b5563',
  'mustang brown': '#6b4c35',
};

function guessHex(name) {
  const lower = name.toLowerCase();
  for (const [k, v] of Object.entries(COLOR_HEX_MAP)) {
    if (lower.includes(k)) return v;
  }
  if (lower.includes('black')) return '#1c1d21';
  if (lower.includes('white')) return '#e5e7eb';
  if (lower.includes('blue')) return '#2563eb';
  if (lower.includes('red')) return '#b91c1c';
  if (lower.includes('green') || lower.includes('teal')) return '#166534';
  if (lower.includes('brown') || lower.includes('bronze') || lower.includes('sand')) return '#8b7355';
  if (lower.includes('grey') || lower.includes('silver')) return '#64748b';
  if (lower.includes('yellow') || lower.includes('gold')) return '#d97706';
  return '#52525b';
}

function slugify(s) {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function parsePrice(str) {
  if (!str) return null;
  const digits = String(str).replace(/[^\d]/g, '');
  if (!digits) return null;
  const num = Number.parseInt(digits, 10);
  return Number.isFinite(num) && num > 0 ? num : null;
}

function parseFirstNumber(str) {
  if (!str) return null;
  const m = String(str).match(/(\d+(?:\.\d+)?)/);
  return m ? Number.parseFloat(m[1]) : null;
}

const TARGET_MODELS = [
  {
    id: 'himalayan-450',
    name: 'Himalayan 450',
    category: 'adventure',
    url: 'https://www.royalenfield.com/in/en/motorcycles/new-himalayan/',
    gmaUrl: 'https://www.royalenfield.com/in/en/gma/all-new-himalayan/',
    pillion_comfort_rating: 4,
    terrain_tags: ['high-altitude', 'off-road', 'highway', 'city'],
    dealer_prep_note: 'Fit 805mm Low Ride Seat before arrival; verify pillion grab-rail and touring screen clearance on test unit.',
    fallbackSpecs: {
      engine_cc: 452,
      power_ps: 40.02,
      torque_nm: 40,
      kerb_weight_kg: 196,
      ground_clearance_mm: 230,
      fuel_tank_l: 17,
      std_seat_height_mm: 825,
      min_seat_height_mm: 805,
    },
  },
  {
    id: 'scram-440',
    name: 'Scram 440',
    category: 'scrambler',
    url: 'https://www.royalenfield.com/in/en/motorcycles/scram-440/',
    gmaUrl: 'https://www.royalenfield.com/in/en/gma/scram-440/',
    pillion_comfort_rating: 4,
    terrain_tags: ['city', 'highway', 'off-road'],
    dealer_prep_note: 'Standard 795mm accessible seat height; check pillion comfort and urban agility on test ride.',
    fallbackSpecs: {
      engine_cc: 443,
      power_ps: 25.4,
      torque_nm: 34,
      kerb_weight_kg: 196,
      ground_clearance_mm: 200,
      fuel_tank_l: 15,
      std_seat_height_mm: 795,
      min_seat_height_mm: 795,
    },
  },
  {
    id: 'guerrilla-450',
    name: 'Guerrilla 450',
    category: 'roadster',
    url: 'https://www.royalenfield.com/in/en/motorcycles/guerrilla-450/',
    gmaUrl: 'https://www.royalenfield.com/in/en/gma/guerrilla-450/',
    pillion_comfort_rating: 3,
    terrain_tags: ['city', 'highway'],
    dealer_prep_note: 'Low 780mm seat height ideal for city and twisties; check rear pillion perch comfort for longer highway stints.',
    fallbackSpecs: {
      engine_cc: 452,
      power_ps: 40.02,
      torque_nm: 40,
      kerb_weight_kg: 185,
      ground_clearance_mm: 169,
      fuel_tank_l: 11,
      std_seat_height_mm: 780,
      min_seat_height_mm: 780,
    },
  },
  {
    id: 'bear-650',
    name: 'Bear 650',
    category: 'scrambler',
    url: 'https://www.royalenfield.com/in/en/motorcycles/bear-650/',
    gmaUrl: 'https://www.royalenfield.com/in/en/gma/bear-650/',
    pillion_comfort_rating: 3,
    terrain_tags: ['highway', 'off-road', 'city'],
    dealer_prep_note: '830mm tall scrambler stance; confirm flat-foot confidence and twin-cylinder torque feel on test loop.',
    fallbackSpecs: {
      engine_cc: 648,
      power_ps: 47.4,
      torque_nm: 56.5,
      kerb_weight_kg: 216,
      ground_clearance_mm: 184,
      fuel_tank_l: 13.7,
      std_seat_height_mm: 830,
      min_seat_height_mm: 830,
    },
  },
  {
    id: 'classic-350',
    name: 'Classic 350',
    category: 'heritage',
    url: 'https://www.royalenfield.com/in/en/motorcycles/classic-350/',
    gmaUrl: 'https://www.royalenfield.com/in/en/gma/classic-350/',
    pillion_comfort_rating: 4,
    terrain_tags: ['city', 'highway'],
    dealer_prep_note: 'Verify touring seat and backrest ergonomics for two-up city and weekend rides.',
    fallbackSpecs: {
      engine_cc: 349,
      power_ps: 20.2,
      torque_nm: 27,
      kerb_weight_kg: 195,
      ground_clearance_mm: 170,
      fuel_tank_l: 13,
      std_seat_height_mm: 805,
      min_seat_height_mm: 805,
    },
  },
];

const cachedChrome = '/home/aryansingh/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome';
const browser = await chromium.launch({
  headless: true,
  ...(fs.existsSync(cachedChrome) ? { executablePath: cachedChrome } : {}),
});
const context = await browser.newContext({
  userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  viewport: { width: 1440, height: 900 },
});
const page = await context.newPage();

async function downloadImage(url, destFile) {
  if (!url) return null;
  const fullUrl = url.startsWith('http') ? url : `https://www.royalenfield.com${url}`;
  try {
    const resp = await context.request.get(fullUrl, {
      headers: { Referer: 'https://www.royalenfield.com/in/en/home/' },
      timeout: 20000,
    });
    if (!resp.ok()) return null;
    const buf = await resp.body();
    if (buf.length < 1000) return null;
    fs.writeFileSync(destFile, buf);
    return true;
  } catch {
    return null;
  }
}

// First visit home page to establish cookies + inspect cf/api/v1/fetch prices if needed
let cfModels = [];
page.on('response', async (res) => {
  if (res.url().includes('/bin/re-platform/revamp/cf/api/v1/fetch') && res.status() === 200) {
    try {
      const json = await res.json();
      if (Array.isArray(json.data)) cfModels = json.data;
    } catch {}
  }
});

console.log('Visiting Royal Enfield India home...');
await page.goto('https://www.royalenfield.com/in/en/home/', { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.waitForTimeout(3000);

const bikes = [];

for (const model of TARGET_MODELS) {
  console.log(`\nScraping model: ${model.name} (${model.url})`);
  await page.goto(model.url, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForTimeout(3500);

  const extracted = await page.evaluate(() => {
    // 1. JSON-LD Product data
    const jsonLdScripts = Array.from(document.querySelectorAll('script[type="application/ld+json"]'));
    let productLd = null;
    for (const s of jsonLdScripts) {
      try {
        const parsed = JSON.parse(s.textContent || '{}');
        if (parsed['@type'] === 'Product' || (Array.isArray(parsed) && parsed.some(x => x['@type'] === 'Product'))) {
          productLd = Array.isArray(parsed) ? parsed.find(x => x['@type'] === 'Product') : parsed;
          break;
        }
      } catch {}
    }

    // 2. Variants from .variants DOM (Mumbai prices via data-price-mb!)
    const priceEls = Array.from(document.querySelectorAll('[data-slide-name]'));
    const viewerEls = Array.from(document.querySelectorAll('[data-frame-prefix][data-product]'));
    const viewerMap = {};
    for (const v of viewerEls) {
      const prod = v.getAttribute('data-product')?.trim();
      const prefix = v.getAttribute('data-frame-prefix')?.trim();
      const img = v.querySelector('img')?.getAttribute('data-src') || v.querySelector('img')?.getAttribute('src');
      if (prod) viewerMap[prod.toLowerCase()] = { prefix, img };
    }

    const domVariants = priceEls.map(el => {
      const name = el.getAttribute('data-slide-name')?.trim();
      const mbPrice = el.getAttribute('data-price-mb')?.trim();
      const slidePrice = el.getAttribute('data-slide-price')?.trim();
      const chPrice = el.getAttribute('data-price-ch')?.trim();
      const imgEl = el.querySelector('img');
      const swatchImg = imgEl?.getAttribute('data-src') || imgEl?.getAttribute('src') || null;
      return { name, mbPrice, slidePrice, chPrice, swatchImg };
    }).filter(v => v.name);

    // 3. Tech specs text
    const specText = document.body.innerText;

    return { productLd, domVariants, viewerMap, specTextSample: specText.slice(0, 6000) };
  });

  // Extract specs from JSON-LD additionalProperty + fallbackSpecs
  const specs = { ...model.fallbackSpecs };
  if (extracted.productLd?.additionalProperty) {
    for (const prop of extracted.productLd.additionalProperty) {
      const k = String(prop.name || '').toLowerCase();
      const v = String(prop.value || '');
      if (k.includes('displacement')) specs.engine_cc = parseFirstNumber(v) ?? specs.engine_cc;
      if (k.includes('maximum power') || k.includes('max power')) specs.power_ps = parseFirstNumber(v) ?? specs.power_ps;
      if (k.includes('maximum torque') || k.includes('max torque')) specs.torque_nm = parseFirstNumber(v) ?? specs.torque_nm;
      if (k.includes('kerb weight')) specs.kerb_weight_kg = parseFirstNumber(v) ?? specs.kerb_weight_kg;
      if (k.includes('ground clearance')) specs.ground_clearance_mm = parseFirstNumber(v) ?? specs.ground_clearance_mm;
      if (k.includes('fuel capacity') || k.includes('fuel tank')) specs.fuel_tank_l = parseFirstNumber(v) ?? specs.fuel_tank_l;
      if (k.includes('seat height')) {
        const sh = parseFirstNumber(v);
        if (sh) {
          specs.std_seat_height_mm = sh;
          if (model.id !== 'himalayan-450') specs.min_seat_height_mm = sh;
        }
      }
    }
  }

  // Build variants from domVariants or JSON-LD
  const cfEntry = cfModels.find(m => m.motorcycleName?.toLowerCase().includes(model.name.toLowerCase()));
  const baseCfPrice = parsePrice(cfEntry?.motorcycleExShowroomPrice) || parsePrice(extracted.productLd?.offers?.lowprice);

  const jsonLdImages = Array.isArray(extracted.productLd?.image)
    ? extracted.productLd.image.map(i => (typeof i === 'string' ? i : i?.url)).filter(Boolean)
    : [];

  const rawVariants = extracted.domVariants.length > 0
    ? extracted.domVariants
    : (Array.isArray(extracted.productLd?.color) ? extracted.productLd.color : ['Standard']).map((c, idx) => ({
        name: c,
        mbPrice: null,
        slidePrice: null,
        chPrice: null,
        swatchImg: jsonLdImages[idx] || cfEntry?.motorcycleFullSizeImage || null,
      }));

  // Deduplicate variants by slug
  const seenVarIds = new Set();
  const variants = [];

  for (const rv of rawVariants) {
    const varId = slugify(rv.name);
    if (!varId || seenVarIds.has(varId)) continue;
    seenVarIds.add(varId);

    const exShowroom =
      parsePrice(rv.mbPrice) ||
      parsePrice(rv.slidePrice) ||
      parsePrice(rv.chPrice) ||
      baseCfPrice ||
      250000;

    // Resolve best studio image URL
    const viewer = extracted.viewerMap[rv.name.toLowerCase()];
    const candidateUrls = [];
    // Try JSON-LD studio shot matching variant slug
    for (const u of jsonLdImages) {
      if (u.toLowerCase().includes(varId) || u.toLowerCase().includes(varId.replace(/-/g, ''))) {
        candidateUrls.push(u);
      }
    }
    // Try viewer frame prefix (RE 360 frame 000 or _000)
    if (viewer?.prefix) {
      candidateUrls.push(`${viewer.prefix}-000.webp`, `${viewer.prefix}_000.webp`, `${viewer.prefix}-001.webp`);
      if (viewer.img && !viewer.img.includes('ar_icon')) candidateUrls.push(viewer.img);
    }
    if (cfEntry?.motorcycleFullSizeImage) candidateUrls.push(cfEntry.motorcycleFullSizeImage);
    if (rv.swatchImg) candidateUrls.push(rv.swatchImg);

    const localFilename = `${model.id}-${varId}.webp`;
    const localDest = path.join(PUBLIC_BIKES_DIR, localFilename);
    let saved = false;
    let sourceUrl = null;

    for (const cand of candidateUrls) {
      const ok = await downloadImage(cand, localDest);
      if (ok) {
        saved = true;
        sourceUrl = cand.startsWith('http') ? cand : `https://www.royalenfield.com${cand}`;
        break;
      }
    }

    // Fallback to CF thumbnail if nothing else saved
    if (!saved && cfEntry?.motorcycleThumbnailImage) {
      const ok = await downloadImage(cfEntry.motorcycleThumbnailImage, localDest);
      if (ok) {
        saved = true;
        sourceUrl = `https://www.royalenfield.com${cfEntry.motorcycleThumbnailImage}`;
      }
    }

    variants.push({
      id: varId,
      name: rv.name,
      hex: guessHex(rv.name),
      ex_showroom_inr: exShowroom,
      image_url: saved ? `/skins/re/bikes/${localFilename}` : `/skins/re/bikes/${model.id}-hero.webp`,
      source_image_url: sourceUrl,
    });
  }

  // Also ensure hero image exists
  const heroFilename = `${model.id}-hero.webp`;
  const heroDest = path.join(PUBLIC_BIKES_DIR, heroFilename);
  let heroUrl = variants[0]?.image_url || `/skins/re/bikes/${heroFilename}`;
  if (cfEntry?.motorcycleFullSizeImage) {
    const ok = await downloadImage(cfEntry.motorcycleFullSizeImage, heroDest);
    if (ok) heroUrl = `/skins/re/bikes/${heroFilename}`;
  } else if (variants[0]?.image_url) {
    heroUrl = variants[0].image_url;
  }

  bikes.push({
    id: model.id,
    name: model.name,
    category: model.category,
    engine_cc: specs.engine_cc,
    power_ps: specs.power_ps,
    torque_nm: specs.torque_nm,
    kerb_weight_kg: specs.kerb_weight_kg,
    ground_clearance_mm: specs.ground_clearance_mm,
    fuel_tank_l: specs.fuel_tank_l,
    std_seat_height_mm: specs.std_seat_height_mm,
    min_seat_height_mm: specs.min_seat_height_mm,
    pillion_comfort_rating: model.pillion_comfort_rating,
    terrain_tags: model.terrain_tags,
    hero_image_url: heroUrl,
    source_url: model.url,
    dealer_prep_note: model.dealer_prep_note,
    variants,
  });

  console.log(`  -> Scraped ${variants.length} variants for ${model.name}, prices:`, variants.map(v => `${v.name}: ₹${v.ex_showroom_inr}`).join(' | '));
}

// 3. Scrape GMA Accessories across model GMA pages
const accMap = new Map();

for (const model of TARGET_MODELS) {
  console.log(`\nScraping GMA accessories for ${model.name}: ${model.gmaUrl}`);
  try {
    await page.goto(model.gmaUrl, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForTimeout(3000);

    const gmaItems = await page.evaluate(() => {
      const cards = Array.from(document.querySelectorAll('.gma-pro'));
      return cards.map(card => {
        const href = card.querySelector('a')?.getAttribute('href') || '';
        const text = card.textContent?.replace(/\s+/g, ' ').trim() || '';
        const img = card.querySelector('img')?.getAttribute('data-src') || card.querySelector('img')?.getAttribute('src') || '';
        return { href, text, img };
      });
    });

    for (const item of gmaItems) {
      const priceMatch = item.text.match(/INR\s*([\d,]+)|₹\s*([\d,]+)/i);
      const price = parsePrice(priceMatch?.[1] || priceMatch?.[2]);
      if (!price) continue;

      const name = item.text.replace(/INR\s*[\d,]+|₹\s*[\d,]+/gi, '').trim();
      if (!name) continue;

      const skuMatch = item.href.match(/([a-z0-9]+)\.html$/i);
      const sku = (skuMatch?.[1] || slugify(name)).toUpperCase();
      const id = slugify(name);

      // Classify functional tag
      const lower = name.toLowerCase();
      const tags = [];
      if (lower.includes('low') && lower.includes('seat')) tags.push('ergonomics_short_rider');
      else if (lower.includes('seat')) tags.push('comfort_seat');
      if (lower.includes('pannier') || lower.includes('top box') || lower.includes('luggage') || lower.includes('screen') || lower.includes('rack') || lower.includes('bag')) tags.push('luggage_touring');
      if (lower.includes('guard') || lower.includes('bash') || lower.includes('sump') || lower.includes('radiator') || lower.includes('protector')) tags.push('protection');
      if (tags.length === 0) tags.push('utility');

      if (!accMap.has(id)) {
        // Download accessory image
        let localImg = null;
        if (item.img) {
          const accFile = `${id}.jpg`;
          const ok = await downloadImage(item.img, path.join(PUBLIC_ACC_DIR, accFile));
          if (ok) localImg = `/skins/re/accessories/${accFile}`;
        }
        accMap.set(id, {
          id,
          sku,
          name,
          price_inr: price,
          compatible_bike_ids: [model.id],
          functional_tags: tags,
          image_url: localImg,
        });
      } else {
        const existing = accMap.get(id);
        if (!existing.compatible_bike_ids.includes(model.id)) {
          existing.compatible_bike_ids.push(model.id);
        }
      }
    }
    console.log(`  -> GMA items collected so far: ${accMap.size}`);
  } catch (err) {
    console.log(`  -> GMA scrape warning for ${model.id}:`, err.message);
  }
}

await browser.close();

// Curate high-signal GMA accessories for the stage (ensure Low Ride Seat, Panniers, Mount/Rails, Touring Screen, Rally Handguards, Engine Guards are included)
let accessories = Array.from(accMap.values());
// Verify if Himalayan 450 Low Ride Seat was on a paginated/filtered view; if not captured in first slice, verify or check its official GMA page directly!
console.log('Total raw accessories scraped:', accessories.length);
console.log('Seat accessories found:', accessories.filter(a => a.name.toLowerCase().includes('seat')).map(a => `${a.name} (${a.sku}): ₹${a.price_inr}`));
console.log('Screen accessories found:', accessories.filter(a => a.name.toLowerCase().includes('screen') || a.name.toLowerCase().includes('wind')).map(a => `${a.name} (${a.sku}): ₹${a.price_inr}`));

// Write raw dump so we can inspect and finalize catalogue.json cleanly
fs.writeFileSync('/tmp/scraped-re-raw.json', JSON.stringify({ bikes, accessories }, null, 2));
console.log('Saved /tmp/scraped-re-raw.json');
