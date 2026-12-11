/** Title-case each word; keeps short particles readable for UI labels. */
export function formatTitleCase(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return trimmed;
  return trimmed
    .split(/\s+/)
    .map((word) => {
      if (word.length <= 2 && /^[a-z]/.test(word)) {
        return word.toUpperCase();
      }
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(" ");
}

const PILLION_LABELS: Record<string, string> = {
  solo: "Solo Rider",
  occasional: "Occasional Pillion",
  frequent: "Regular Pillion",
};

export function formatPillionLabel(value: string): string {
  return PILLION_LABELS[value.toLowerCase()] ?? formatTitleCase(value);
}

const STYLE_LABELS: Record<string, string> = {
  open: "Open Riding",
  adventure: "Adventure",
  scrambler: "Scrambler",
  roadster: "Weekend Rides",
  heritage: "Heritage",
  commute: "Daily Commute",
};

export function formatStyleLabel(value: string): string {
  const key = value.toLowerCase();
  if (STYLE_LABELS[key]) return STYLE_LABELS[key];
  if (key.includes("weekend")) return "Weekend Rides";
  return formatTitleCase(value);
}