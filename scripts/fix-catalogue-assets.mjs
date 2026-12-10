import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT = process.cwd();
const CATALOGUE_PATH = path.join(ROOT, 'skins/re/catalogue.json');
const PUBLIC_BIKES_DIR = path.join(ROOT, 'public/skins/re/bikes');
const PUBLIC_ACC_DIR = path.join(ROOT, 'public/skins/re/accessories');

const catalogue = JSON.parse(fs.readFileSync(CATALOGUE_PATH, 'utf8'));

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
  if (fullUrl.includes('goan-classic') || fullUrl.includes('tank-shots') || fullUrl.includes('/tanks/')) {
    return null;
  }
  try {
    const resp = await context.request.get(fullUrl, {
      headers: { Referer: 'https://www.royalenfield.com/in/en/home/' },
      timeout: 20000,
    });
    if (!resp.ok()) return null;
    const buf = await resp.body();
    if (buf.length < 3000) return null;
    fs.writeFileSync(destFile, buf);
    return {
      fullUrl,
      size: buf.length,
      hash: crypto.createHash('md5').update(buf).digest('hex').slice(0, 8),
    };
  } catch {
    return null;
  }
}

function slugify(s) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

function parsePrice(str) {
  if (!str) return null;
  const digits = String(str).replace(/[^\d]/g, '');
  const n = Number.parseInt(digits, 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

// 1. Fix Classic 350, Scram 440, Guerrilla 450, Bear 650 full-bike studio images
for (const bike of catalogue.bikes) {
  if (bike.id === 'himalayan-450') continue; // Himalayan 450 already has 5 distinct studio shots
  console.log(`\nChecking authentic images for ${bike.name} (${bike.source_url})`);
  await page.goto(bike.source_url, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForTimeout(3500);

  const media = await page.evaluate(() => {
    const jsonLd = Array.from(document.querySelectorAll('script[type="application/ld+json"]'))
      .flatMap((s) => {
        try {
          const p = JSON.parse(s.textContent || '{}');
          if (p['@type'] === 'Product' && Array.isArray(p.image)) {
            return p.image.map((i) => (typeof i === 'string' ? i : i?.url)).filter(Boolean);
          }
        } catch {}
        return [];
      });

    const viewers = Array.from(document.querySelectorAll('[data-frame-prefix]')).map((el) => ({
      product: el.getAttribute('data-product') || '',
      prefix: el.getAttribute('data-frame-prefix') || '',
    }));

    const imgs = Array.from(document.querySelectorAll('img'))
      .map((i) => i.getAttribute('src') || i.getAttribute('data-src') || '')
      .filter((s) => s && !s.includes('ar_icon') && !s.includes('360.svg') && !s.includes('goan-classic') && !s.includes('tank-shots') && !s.includes('/tanks/'));

    return { jsonLd, viewers, imgs };
  });

  // Find a genuine model hero image (never goan-classic)
  const modelKey = bike.id.split('-')[0]; // classic, bear, guerrilla, scram
  const modelImgs = [...media.jsonLd, ...media.imgs].filter((u) => {
    const lu = u.toLowerCase();
    return (
      (lu.includes(bike.id) || lu.includes(modelKey)) &&
      !lu.includes('goan-classic') &&
      !lu.includes('tank-shots') &&
      !lu.includes('/tanks/') &&
      !lu.includes('banner/mobile')
    );
  });

  // Update hero image if it was goan-classic or missing
  let heroSaved = false;
  for (const cand of modelImgs) {
    const res = await downloadImage(cand, path.join(PUBLIC_BIKES_DIR, `${bike.id}-hero.webp`));
    if (res) {
      bike.hero_image_url = `/skins/re/bikes/${bike.id}-hero.webp`;
      console.log(`  [HERO OK] ${bike.id} -> ${res.fullUrl}`);
      heroSaved = true;
      break;
    }
  }

  for (const variant of bike.variants) {
    const slug = variant.id;
    const norm = variant.name.toLowerCase().replace(/[^a-z0-9]/g, '');
    const candidates = [];

    for (const u of [...media.jsonLd, ...media.imgs]) {
      const lu = u.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (lu.includes(norm) && !u.includes('tank-shots') && !u.includes('/tanks/') && !u.includes('goan-classic')) {
        candidates.push(u);
      }
    }

    const vMatch = media.viewers.find((v) => v.product.toLowerCase().replace(/[^a-z0-9]/g, '') === norm);
    if (vMatch?.prefix) {
      const p = vMatch.prefix;
      const last = p.split('/').pop();
      candidates.push(
        `${p}-000.webp`,
        `${p}_000.webp`,
        `${p}-001.webp`,
        `${p}/000.webp`,
        `${p}/001.webp`,
        `${p}-01.webp`,
        `${p}-1.webp`,
        `${p}_1.webp`,
        `${p}-000.png`,
        `${p}-001.png`,
        `${p}/${last}-000.webp`,
        `${p}.webp`
      );
    }

    const dest = path.join(PUBLIC_BIKES_DIR, `${bike.id}-${slug}.webp`);
    let savedVariant = false;
    for (const cand of candidates) {
      const res = await downloadImage(cand, dest);
      if (res) {
        variant.image_url = `/skins/re/bikes/${bike.id}-${slug}.webp`;
        variant.source_image_url = res.fullUrl;
        console.log(`    [VAR OK] ${variant.name} -> ${res.hash} ${res.fullUrl}`);
        savedVariant = true;
        break;
      }
    }

    if (!savedVariant && heroSaved) {
      fs.copyFileSync(path.join(PUBLIC_BIKES_DIR, `${bike.id}-hero.webp`), dest);
      variant.image_url = `/skins/re/bikes/${bike.id}-${slug}.webp`;
      variant.source_image_url = `model-hero:${bike.hero_image_url}`;
    }
  }
}

// 2. Scrape GMA accessories for Classic 350, Guerrilla 450, Bear 650, Scram 440
const GMA_PAGES = [
  { bikeId: 'classic-350', url: 'https://www.royalenfield.com/in/en/gma/classic-350/' },
  { bikeId: 'guerrilla-450', url: 'https://www.royalenfield.com/in/en/gma/guerrilla-450/' },
  { bikeId: 'bear-650', url: 'https://www.royalenfield.com/in/en/gma/bear-650/' },
  { bikeId: 'scram-440', url: 'https://www.royalenfield.com/in/en/gma/scram-440/' },
];

for (const entry of GMA_PAGES) {
  console.log(`\nScraping GMA for ${entry.bikeId}: ${entry.url}`);
  await page.goto(entry.url, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => {});
  await page.waitForTimeout(3000);

  const items = await page.evaluate(() => {
    return Array.from(document.querySelectorAll('.gma-pro')).map((card) => ({
      href: card.querySelector('a')?.getAttribute('href') || '',
      text: card.textContent?.replace(/\s+/g, ' ').trim() || '',
      img: card.querySelector('img')?.getAttribute('data-src') || card.querySelector('img')?.getAttribute('src') || '',
    }));
  });

  let addedForBike = 0;
  for (const item of items) {
    const priceMatch = item.text.match(/INR\s*([\d,]+)|₹\s*([\d,]+)/i);
    const price = parsePrice(priceMatch?.[1] || priceMatch?.[2]);
    if (!price) continue;
    const name = item.text.replace(/INR\s*[\d,]+|₹\s*[\d,]+/gi, '').trim();
    if (!name) continue;
    const id = slugify(name);
    const skuMatch = item.href.match(/([a-z0-9]+)\.html$/i);
    const sku = (skuMatch?.[1] || id).toUpperCase();

    const lower = name.toLowerCase();
    const tags = [];
    if (lower.includes('low') && lower.includes('seat')) tags.push('ergonomics_short_rider');
    else if (lower.includes('passenger') || lower.includes('backrest') || lower.includes('pillion')) tags.push('pillion_comfort');
    else if (lower.includes('seat')) tags.push('comfort_seat');
    if (lower.includes('pannier') || lower.includes('top box') || lower.includes('rack') || lower.includes('screen') || lower.includes('flyscreen') || lower.includes('wind') || lower.includes('bag')) tags.push('luggage_touring');
    if (lower.includes('guard') || lower.includes('sump') || lower.includes('bash') || lower.includes('radiator') || lower.includes('cowl')) tags.push('protection');
    if (tags.length === 0) tags.push('utility');

    const existing = catalogue.accessories.find((a) => a.id === id || a.sku === sku);
    if (existing) {
      if (!existing.compatible_bike_ids.includes(entry.bikeId)) {
        existing.compatible_bike_ids.push(entry.bikeId);
      }
      addedForBike++;
    } else if (addedForBike < 6) {
      let localImg = null;
      if (item.img) {
        const res = await downloadImage(item.img, path.join(PUBLIC_ACC_DIR, `${id}.jpg`));
        if (res) localImg = `/skins/re/accessories/${id}.jpg`;
      }
      catalogue.accessories.push({
        id,
        sku,
        name,
        price_inr: price,
        compatible_bike_ids: [entry.bikeId],
        functional_tags: tags,
        image_url: localImg,
      });
      addedForBike++;
    }
  }
  console.log(`  -> Accessories linked to ${entry.bikeId}: ${catalogue.accessories.filter((a) => a.compatible_bike_ids.includes(entry.bikeId)).length}`);
}

await browser.close();
fs.writeFileSync(CATALOGUE_PATH, JSON.stringify(catalogue, null, 2));
console.log('\nUpdated skins/re/catalogue.json cleanly!');
for (const b of catalogue.bikes) {
  const accs = catalogue.accessories.filter((a) => a.compatible_bike_ids.includes(b.id));
  console.log(`  ${b.id}: ${b.variants.length} variants, hero=${b.hero_image_url}, compatible_accessories=${accs.length}`);
}
