"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatCurrency } from "@/lib/services/invoice/calculator";

const SERIES = [
  { key: "income", label: "Masuk", color: "var(--chart-in)" },
  { key: "expense", label: "Keluar", color: "var(--chart-out)" },
] as const;

interface FinancialChartProps {
  data: { name: string; income: number; expense: number }[];
  currency: string;
}

export function FinancialChart({ data, currency }: FinancialChartProps) {
  const compact = new Intl.NumberFormat("id-ID", { notation: "compact", maximumFractionDigits: 1 });
  const tick = { fill: "var(--color-text-secondary)", fontSize: 12 };

  return (
    <figure>
      <ul className="mb-3 flex gap-4 text-sm text-brand-muted">
        {SERIES.map((series) => (
          <li key={series.key} className="flex items-center gap-2">
            <span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm" style={{ background: series.color }} />
            {series.label}
          </li>
        ))}
      </ul>
      <div className="h-64 w-full" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} barGap={2} margin={{ top: 4, right: 0, left: 0, bottom: 0 }} accessibilityLayer={false}>
            <CartesianGrid vertical={false} stroke="var(--color-border)" />
            <XAxis dataKey="name" axisLine={false} tickLine={false} tick={tick} minTickGap={8} />
            <YAxis axisLine={false} tickLine={false} tick={tick} width={56} tickFormatter={(value: number) => compact.format(value)} />
            <Tooltip
              cursor={{ fill: "var(--color-text-primary)", fillOpacity: 0.05 }}
              isAnimationActive={false}
              content={({ active, payload, label }) =>
                active && payload?.length ? (
                  <div className="rounded-lg border border-brand-border bg-brand-surface p-3 text-sm shadow-lg">
                    <p className="mb-1 font-semibold text-brand-text">{label}</p>
                    {SERIES.map((series) => (
                      <p key={series.key} className="flex items-center gap-2 tabular-nums text-brand-text">
                        <span className="h-2.5 w-2.5 rounded-sm" style={{ background: series.color }} />
                        {series.label} {formatCurrency(Number(payload.find((item) => item.dataKey === series.key)?.value ?? 0), currency)}
                      </p>
                    ))}
                  </div>
                ) : null
              }
            />
            {SERIES.map((series) => (
              <Bar key={series.key} dataKey={series.key} fill={series.color} radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <table className="sr-only">
        <caption>Uang masuk dan keluar per bulan</caption>
        <thead>
          <tr>
            <th scope="col">Bulan</th>
            <th scope="col">Masuk</th>
            <th scope="col">Keluar</th>
          </tr>
        </thead>
        <tbody>
          {data.map((row) => (
            <tr key={row.name}>
              <th scope="row">{row.name}</th>
              <td>{formatCurrency(row.income, currency)}</td>
              <td>{formatCurrency(row.expense, currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
