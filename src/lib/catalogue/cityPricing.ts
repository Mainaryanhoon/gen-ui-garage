export const SUPPORTED_CITIES = [
  "Mumbai",
  "Delhi",
  "Bengaluru",
  "Kolkata",
  "Pune",
] as const;

export type SupportedCity = (typeof SUPPORTED_CITIES)[number];

export const CITY_TAX_MULTIPLIER: Record<
  SupportedCity,
  { rtoRate: number; insuranceEstimate: number; handlingFee: number; state: string }
> = {
  Mumbai: { rtoRate: 0.12, insuranceEstimate: 24500, handlingFee: 2500, state: "Maharashtra" },
  Pune: { rtoRate: 0.12, insuranceEstimate: 14200, handlingFee: 2500, state: "Maharashtra" },
  Delhi: { rtoRate: 0.08, insuranceEstimate: 13800, handlingFee: 2500, state: "Delhi" },
  Bengaluru: { rtoRate: 0.17, insuranceEstimate: 15000, handlingFee: 2500, state: "Karnataka" },
  Kolkata: { rtoRate: 0.1, insuranceEstimate: 14000, handlingFee: 2500, state: "West Bengal" },
};

export function isSupportedCity(value: string): value is SupportedCity {
  return (SUPPORTED_CITIES as readonly string[]).includes(value);
}

export function parseCityFromText(text: string): SupportedCity | null {
  const q = text.toLowerCase();
  if (/\bbengaluru\b|\bbangalore\b/.test(q)) return "Bengaluru";
  if (/\bkolkata\b|\bcalcutta\b/.test(q)) return "Kolkata";
  if (/\bdelhi\b|\bncr\b/.test(q)) return "Delhi";
  if (/\bpune\b/.test(q)) return "Pune";
  if (/\bmumbai\b|\bbombay\b/.test(q)) return "Mumbai";
  return null;
}

export function cityRulesRecord() {
  return Object.fromEntries(
    SUPPORTED_CITIES.map((city) => {
      const row = CITY_TAX_MULTIPLIER[city];
      return [
        city,
        {
          city,
          state: row.state,
          rtoRate: row.rtoRate,
          insuranceEstimate: row.insuranceEstimate,
          handlingFee: row.handlingFee,
        },
      ];
    })
  );
}
