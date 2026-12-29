import { formatCurrency } from "@/lib/services/invoice/calculator";

/** Amounts per category or client, drawn on one shared scale so rows can be compared by length. */
export function Breakdown({
  rows,
  currency,
  tone,
  empty,
}: {
  rows: { name: string; value: number }[];
  currency: string;
  tone: "in" | "out";
  empty: string;
}) {
  if (rows.length === 0) return <p className="py-6 text-sm text-brand-muted">{empty}</p>;
  const sorted = [...rows].sort((a, b) => b.value - a.value);
  const peak = sorted[0].value;

  return (
    <ul className="space-y-3">
      {sorted.map((row) => (
        <li key={row.name}>
          <div className="flex items-baseline justify-between gap-4 text-sm">
            <span className="min-w-0 break-words text-brand-text">{row.name}</span>
            <span className="shrink-0 tabular-nums text-brand-text">{formatCurrency(row.value, currency)}</span>
          </div>
          <div
            aria-hidden="true"
            className={`mt-1 h-2 rounded-r-sm ${tone === "in" ? "bg-chart-in" : "bg-chart-out"}`}
            style={{ width: `${Math.max(1, (row.value / peak) * 100)}%` }}
          />
        </li>
      ))}
    </ul>
  );
}
