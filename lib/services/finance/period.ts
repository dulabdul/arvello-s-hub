import { addDays, formatDate, wibDate } from "@/lib/dates";

export const PERIOD_OPTIONS = [
  { value: "this_month", label: "Bulan ini" },
  { value: "last_month", label: "Bulan lalu" },
  { value: "last_3_months", label: "3 bulan terakhir" },
  { value: "this_year", label: "Tahun ini" },
  { value: "last_year", label: "Tahun lalu" },
  { value: "all", label: "Semua waktu" },
  { value: "custom", label: "Pilih tanggal" },
] as const;

export type PeriodKey = (typeof PERIOD_OPTIONS)[number]["value"];

interface DateRange {
  label: string;
  start: Date;
  endExclusive: Date;
}

export interface Period extends DateRange {
  key: PeriodKey;
  /** First and last calendar day in Jakarta, both included. Empty for all time. */
  from: string;
  to: string;
  previous: DateRange | null;
}

const isoDay = (year: number, monthIndex: number, day: number) => new Date(Date.UTC(year, monthIndex, day)).toISOString().slice(0, 10);
const startOf = (day: string) => new Date(`${day}T00:00:00+07:00`);
const isRealDay = (day: string) => /^20\d{2}-\d{2}-\d{2}$/.test(day) && new Date(`${day}T00:00:00Z`).toJSON()?.slice(0, 10) === day;

export function isDateRange(from: string, to: string): boolean {
  return isRealDay(from) && isRealDay(to) && from <= to;
}

/** The same day some months earlier. A day that month does not have becomes its last day. */
function monthsBefore(day: string, months: number): string {
  const [year, month, date] = day.split("-").map(Number);
  const lastDay = isoDay(year, month - months, 0);
  const sameDay = isoDay(year, month - 1 - months, date);
  return sameDay < lastDay ? sameDay : lastDay;
}

function rangeLabel(from: string, to: string): string {
  const [year, month] = from.split("-").map(Number);
  if (from === isoDay(year, 0, 1) && to === isoDay(year, 11, 31)) return `tahun ${year}`;
  if (from === isoDay(year, month - 1, 1) && to === isoDay(year, month, 0)) {
    return new Date(`${from}T00:00:00Z`).toLocaleDateString("id-ID", { month: "long", year: "numeric", timeZone: "UTC" });
  }
  const end = formatDate(startOf(to));
  if (from === to) return end;
  const parts = formatDate(startOf(from)).split(" ");
  const shared = from.slice(0, 7) === to.slice(0, 7) ? 1 : from.slice(0, 4) === to.slice(0, 4) ? 2 : 3;
  return `${parts.slice(0, shared).join(" ")} sampai ${end}`;
}

function dateRange(from: string, to: string): DateRange {
  return { label: rangeLabel(from, to), start: startOf(from), endExclusive: startOf(addDays(to, 1)) };
}

/** Turns the period in the URL into exact dates. Anything it does not recognise becomes all time. */
export function resolvePeriod(input: { period?: string; from?: string; to?: string }, now = new Date()): Period {
  const today = wibDate(now);
  const [year, month] = today.split("-").map(Number);
  const m = month - 1;

  const calendar = (key: PeriodKey, from: string, to: string, months: number): Period => {
    const previousFrom = monthsBefore(from, months);
    // A period that is still running is compared with the same number of days, not with a finished one.
    const [toYear, toMonth] = to.split("-").map(Number);
    const previousTo = today < to ? monthsBefore(today, months) : isoDay(toYear, toMonth - months, 0);
    return { key, from, to, ...dateRange(from, to), previous: dateRange(previousFrom, previousTo) };
  };

  switch (input.period) {
    case "this_month":
      return calendar("this_month", isoDay(year, m, 1), isoDay(year, m + 1, 0), 1);
    case "last_month":
      return calendar("last_month", isoDay(year, m - 1, 1), isoDay(year, m, 0), 1);
    case "last_3_months":
      return calendar("last_3_months", isoDay(year, m - 2, 1), isoDay(year, m + 1, 0), 3);
    case "this_year":
      return calendar("this_year", isoDay(year, 0, 1), isoDay(year, 11, 31), 12);
    case "last_year":
      return calendar("last_year", isoDay(year - 1, 0, 1), isoDay(year - 1, 11, 31), 12);
    case "custom": {
      const { from = "", to = "" } = input;
      if (!isDateRange(from, to)) break;
      const lastDay = from <= today && today < to ? today : to;
      const length = (Date.parse(lastDay) - Date.parse(from)) / 86_400_000 + 1;
      return { key: "custom", from, to, ...dateRange(from, to), previous: dateRange(addDays(from, -length), addDays(from, -1)) };
    }
  }
  return {
    key: "all",
    from: "",
    to: "",
    label: "semua waktu",
    start: startOf("2000-01-01"),
    endExclusive: startOf("2100-01-01"),
    previous: null,
  };
}
