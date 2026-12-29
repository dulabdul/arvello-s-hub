import { addDays } from "@/lib/dates";

/** Moves a calendar date forward by months, clamping to the last day of short months. */
export function addMonths(isoDate: string, months: number, dayOfMonth: number): string {
  const [year, month] = isoDate.split("-").map(Number);
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(dayOfMonth, lastDay));
  return target.toISOString().slice(0, 10);
}

export interface ProjectionInput {
  today: string;
  months: number;
  receivables: { dueDate: string; amount: number }[];
  recurring: { type: "INCOME" | "EXPENSE"; amount: number; nextDate: string; intervalMonths: number; dayOfMonth: number; dueInDays: number }[];
}

export interface ProjectionMonth {
  month: string;
  incoming: number;
  outgoing: number;
  net: number;
}

/**
 * Expected cash per month from what is already recorded: unpaid invoices on their due date,
 * plus active schedules. Overdue invoices count in the current month.
 */
export function projectCashFlow({ today, months, receivables, recurring }: ProjectionInput): ProjectionMonth[] {
  const firstOfMonth = `${today.slice(0, 7)}-01`;
  const rows = Array.from({ length: months }, (_, index) => ({
    month: addMonths(firstOfMonth, index, 1).slice(0, 7),
    incoming: 0,
    outgoing: 0,
    net: 0,
  }));
  const byMonth = new Map(rows.map((row) => [row.month, row]));
  const rowFor = (date: string) => byMonth.get((date < today ? today : date).slice(0, 7));

  for (const { dueDate, amount } of receivables) {
    const row = rowFor(dueDate);
    if (row) row.incoming += amount;
  }

  const lastMonth = rows[rows.length - 1].month;
  for (const item of recurring) {
    let date = item.nextDate;
    while (date.slice(0, 7) <= lastMonth) {
      const row = rowFor(item.type === "INCOME" ? addDays(date, item.dueInDays) : date);
      if (row) row[item.type === "INCOME" ? "incoming" : "outgoing"] += item.amount;
      date = addMonths(date, item.intervalMonths, item.dayOfMonth);
    }
  }

  for (const row of rows) row.net = row.incoming - row.outgoing;
  return rows;
}
