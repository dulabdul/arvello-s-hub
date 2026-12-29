/** Every date the app shows or defaults to is a calendar date in Jakarta (WIB). */
const TIME_ZONE = "Asia/Jakarta";
const DAY_MS = 86_400_000;

const isoFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

type DateInput = string | Date;

export function wibDate(value: DateInput = new Date()): string {
  return isoFormatter.format(new Date(value));
}

export function addDays(isoDate: string, days: number): string {
  return new Date(Date.parse(`${isoDate}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Whole calendar days from today to `value`. Negative means the date has passed. */
export function daysUntil(value: DateInput, today: DateInput = new Date()): number {
  return Math.round((Date.parse(wibDate(value)) - Date.parse(wibDate(today))) / DAY_MS);
}

export function formatDate(value: DateInput | null | undefined, style: "short" | "long" = "short"): string {
  if (!value) return "Belum diatur";
  return new Date(value).toLocaleDateString("id-ID", {
    timeZone: TIME_ZONE,
    day: "numeric",
    month: style === "long" ? "long" : "short",
    year: "numeric",
  });
}

export function relativeDay(value: DateInput, today: DateInput = new Date()): string {
  const days = daysUntil(value, today);
  if (days === 0) return "hari ini";
  if (days === 1) return "besok";
  return days > 0 ? `${days} hari lagi` : `lewat ${-days} hari`;
}
