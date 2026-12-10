/**
 * Downloads per-colour studio images from Royal Enfield model pages
 * and updates skins/re/catalogue.json source_image_url + local public assets.
 */
import { chromium } from "playwright";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const CATALOGUE_PATH = path.join(ROOT, "skins/re/catalogue.json");
const BIKE_DIR = path.join(ROOT, "public/skins/re/bikes");
const RE = "https://www.royalenfield.com/content/dam/royal-enfield/motorcycles";
const cachedChrome =
  "/home/aryansingh/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome";

const CLASSIC_COLOR_SLUG = {
  "commando-sand": "cammando-sand",
  "gorkha-green": "gorkha-edition",
};

const PAGE_BY_BIKE = {
  "himalayan-450": "himalayan",
  "scram-440": "scram-440",
  "guerrilla-450": "guerrilla-450",
  "bear-650": "bear-650",
  "classic-350": "classic-350",
};

/** Canonical RE product-shot URLs (India model pages, Dec 2025). */
const VARIANT_REMOTE_OVERRIDES = {
  "scram-440": {
    "force-blue": `${RE}/scram-440/colours/product-shots/new/flash-blue/flash-blue1.png`,
    "force-grey": `${RE}/scram-440/colours/product-shots/new/flash-grey/flash-grey1.png`,
    "force-teal": `${RE}/scram-440/colours/product-shots/new/falsh-teal/flash-teal1.png`,
    "trail-green": `${RE}/scram-440/colours/product-shots/new/trail-green/trail-green1.png`,
  },
  "guerrilla-450": {
    "apex-red": `${RE}/guerrilla-450/new/product-shots/apex-red/apex-red1.png`,
    "apex-black": `${RE}/guerrilla-450/new/product-shots/apex-grey/apex-grey1.png`,
    "apex-green": `${RE}/guerrilla-450/new/product-shots/apex-green/apex-green1.png`,
    "twilight-blue": `${RE}/guerrilla-450/new/product-shots/twilight_blue/twilight-blue1.png`,
    "shadow-ash": `${RE}/guerrilla-450/new/product-shots/shadow-ash/shadow-ash1.png`,
    "peix-bronze": `${RE}/guerrilla-450/new/product-shots/peix-bronze/peix-bronze1.png`,
    "smoke-silver": `${RE}/guerrilla-450/new/product-shots/smoke-silver/smoke-silver1.png`,
    "brava-blue": `${RE}/guerrilla-450/new/product-shots/brava-blue/brava-blue1.png`,
  },
  "bear-650": {
    "boardwalk-white": `${RE}/bear-650/rena/product-shots/boardwalk-white/boardwalk-white1.png`,
    "wild-honey": `${RE}/bear-650/rena/product-shots/wild-honey/wild-honey1.png`,
    "golden-shadow": `${RE}/bear-650/rena/product-shots/golden-shadow-black/golden-shadow-black1.png`,
    "two-four-nine": `${RE}/bear-650/rena/product-shots/white-249/white1.png`,
  },
};

function localFileName(bikeId, variantId, ext) {
  return path.join(BIKE_DIR, `${bikeId}-${variantId}.${ext}`);
}

function publicUrl(bikeId, variantId, ext) {
  return `/skins/re/bikes/${bikeId}-${variantId}.${ext}`;
}

function classicColorUrl(variantId) {
  const slug = CLASSIC_COLOR_SLUG[variantId] ?? variantId;
  return `${RE}/new-classic-350/revamp/colors/${slug}/${slug}1.png`;
}

function fileMd5(filePath) {
  if (!fs.existsSync(filePath)) return null;
  return crypto.createHash("md5").update(fs.readFileSync(filePath)).digest("hex");
}

async function download(ctx, url, dest) {
  const res = await ctx.request.get(url, {
    headers: { Referer: "https://www.royalenfield.com/" },
    timeout: 30000,
  });
  if (!res.ok()) return false;
  fs.writeFileSync(dest, await res.body());
  return true;
}

function resolveRemoteUrl(bike, variant) {
  const overrides = VARIANT_REMOTE_OVERRIDES[bike.id];
  if (overrides?.[variant.id]) return overrides[variant.id];
  if (bike.id === "classic-350") return classicColorUrl(variant.id);
  if (variant.source_image_url?.startsWith("http")) return variant.source_image_url;
  return null;
}

const catalogue = JSON.parse(fs.readFileSync(CATALOGUE_PATH, "utf8"));
fs.mkdirSync(BIKE_DIR, { recursive: true });

const browser = await chromium.launch({
  headless: true,
  ...(fs.existsSync(cachedChrome) ? { executablePath: cachedChrome } : {}),
});
const context = await browser.newContext();

let updated = 0;

for (const bike of catalogue.bikes) {
  if (!PAGE_BY_BIKE[bike.id]) continue;

  // Refresh Himalayan CDN studio shots from catalogue source URLs
  for (const variant of bike.variants) {
    const remoteUrl = resolveRemoteUrl(bike, variant);
    if (!remoteUrl) {
      console.warn("SKIP no URL", bike.id, variant.id);
      continue;
    }

    const ext = remoteUrl.match(/\.(webp|png|jpg)(\?|$)/i)?.[1]?.toLowerCase() ?? "png";
    const dest = localFileName(bike.id, variant.id, ext);
    const ok = await download(context, remoteUrl, dest);
    if (!ok) {
      console.warn("SKIP download failed", bike.id, variant.id, remoteUrl);
      continue;
    }
    variant.source_image_url = remoteUrl;
    variant.image_url = publicUrl(bike.id, variant.id, ext);
    updated++;
    console.log("OK", bike.id, variant.id, "->", variant.image_url);
  }
}

fs.writeFileSync(CATALOGUE_PATH, `${JSON.stringify(catalogue, null, 2)}\n`);
await browser.close();

console.log(`\nUpdated ${updated} variant image assets.`);

let dupFailures = 0;
for (const bike of catalogue.bikes) {
  const hashes = new Map();
  for (const variant of bike.variants) {
    const ext = variant.image_url.match(/\.(\w+)$/)?.[1] ?? "png";
    const file = localFileName(bike.id, variant.id, ext);
    const md5 = fileMd5(file);
    if (!md5) {
      console.warn("MISSING file", file);
      dupFailures++;
      continue;
    }
    const prev = hashes.get(md5);
    if (prev) {
      console.error(`DUPLICATE ${bike.id}: ${variant.id} same as ${prev} (${md5})`);
      dupFailures++;
    } else {
      hashes.set(md5, variant.id);
    }
  }
  console.log(`✓ ${bike.id}: ${hashes.size} unique variant images`);
}

if (dupFailures > 0) {
  console.error(`\nDuplicate/missing checks failed: ${dupFailures}`);
  process.exit(1);
}
console.log("\nAll bikes: zero duplicate variant image hashes.");