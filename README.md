# The Garage — Royal Enfield Generative UI Experience

Full-screen Generative UI motorcycle discovery, configuration, Mumbai on-road pricing, EMI estimation, and test-ride booking stage for Royal Enfield.

## Architecture & Day 1 Decisions

- **Day 1 Gate (A2UI 1.0 vs. Locked 5-Component Zod Contract):** Locked the strict 5-component Zod contract (`ComparisonCard`, `ConfigCard`, `CalculatorCard`, `BookingCard`, `HandoffBrief`, plus `null` for off-script text replies) backed by Google ADK (`@google/adk`) and deterministic catalogue hydration in `src/lib/catalogue/builders.ts`.
- **Two-Skin Ready:** UI components and labels are driven by `skins/re/theme.json` and `skins/re/catalogue.json`.
- **Mumbai Fixed Demo Anchor:** Pricing (`12%` Maharashtra RTO + insurance + handling), scraped Royal Enfield ex-showroom rates (`data-price-mb`), GMA accessory SKUs, and generic Mumbai showrooms (`Dealer A – Andheri`, `Dealer B – Bandra`, `Dealer C – Lower Parel`, `Dealer D – Powai`) are anchored in `skins/re/catalogue.json`.
- **Priya's Arrival Budget:** Deterministically derived from the configured Himalayan 450 Hanle Black build + Mumbai on-road fees + Spiti starter accessories (`₹4,04,511`) with ~₹20k headroom (`₹4,25,000`).
- **Hidden Technical Mode:** Press `Shift + J` anywhere outside text inputs to inspect the live component spec JSON.

## Local Development

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) (or pass rider hand-off query params like `/?rider=Priya&budget=425000&destination=Spiti+Valley&month=June&height=5%273%22&pillion=occasional`).

## Refreshing the Royal Enfield Mumbai Scrape

```bash
node scripts/scrape-re.mjs
node scripts/build-catalogue.mjs
```

## Enabling Live Vertex AI (`asia-south1`) with Google ADK

Copy `.env.example` to `.env.local` and supply `GOOGLE_CLOUD_PROJECT`, `GOOGLE_CLOUD_LOCATION=asia-south1`, and `GOOGLE_APPLICATION_CREDENTIALS` (or `GEMINI_API_KEY`). Without credentials, the server runs the identical grounded tool logic deterministically.
