import type { Metadata } from "next";
import { Breakdown } from "@/components/modules/Breakdown";
import { FinanceToolbar } from "@/components/modules/FinanceToolbar";
import { FinancialChart } from "@/components/modules/FinancialChart";
import { Topbar } from "@/components/modules/Topbar";
import { TransactionList } from "@/components/modules/TransactionList";
import { LinkButton } from "@/components/ui/Button";
import { Card, CardHeader } from "@/components/ui/Card";
import { getCashFlowProjection } from "@/lib/services/billing/projection";
import { resolvePeriod } from "@/lib/services/finance/period";
import { getNetProfit, getPeriodReport } from "@/lib/services/finance/reports";
import { formatCurrency } from "@/lib/services/invoice/calculator";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Keuangan" };

const monthName = (isoMonth: string) =>
  new Date(`${isoMonth}-01T00:00:00Z`).toLocaleDateString("id-ID", { month: "long", year: "numeric", timeZone: "UTC" });

function comparison(current: number, previous: number, label: string, money: (amount: number) => string): string {
  if (current === previous) return `Sama dengan ${label}.`;
  return `${current > previous ? "Naik" : "Turun"} ${money(Math.abs(current - previous))} dari ${label} (${money(previous)}).`;
}

export default async function FinancePage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await props.searchParams;
  const param = (name: string) => [params[name]].flat()[0];
  const period = resolvePeriod({ period: param("period"), from: param("from"), to: param("to") });
  const { label, previous } = period;
  const currency = param("currency")?.toUpperCase() === "USD" ? "USD" : "IDR";
  const [report, previousNet, projection] = await Promise.all([
    getPeriodReport(period.start, period.endExclusive, currency),
    previous && getNetProfit(previous.start, previous.endExclusive, currency),
    getCashFlowProjection(currency),
  ]);
  const months = report.monthlyData;
  const monthsInPeriod = months.filter((month) => month.inPeriod);
  const money = (amount: number) => formatCurrency(amount, currency);

  return (
    <div className="flex min-h-dvh flex-col">
      <Topbar title="Keuangan" subtitle="Uang masuk, keluar, dan perkiraan tiga bulan ke depan." />
      <div className="mx-auto w-full max-w-7xl space-y-8 px-4 py-6 @lg:px-6">
        <FinanceToolbar
          key={`${period.key}:${period.from}:${period.to}`}
          period={{ key: period.key, from: period.from, to: period.to }}
          report={{
            title: "Laporan Keuangan",
            periodLabel: label.charAt(0).toUpperCase() + label.slice(1),
            currency,
            totalIncome: report.totalIncome,
            totalExpense: report.totalExpense,
            netProfit: report.netProfit,
            transactions: report.transactions,
            monthlyData: monthsInPeriod.length > 1 ? monthsInPeriod : undefined,
            pendingReceivables: report.pendingReceivables,
            topClients: report.topClients,
          }}
        />

        <section aria-labelledby="ringkasan" className="grid items-end gap-6 @3xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <div>
            <h2 id="ringkasan" className="text-sm text-brand-muted">Bersih, {label}</h2>
            <p className={`break-words text-4xl font-bold tabular-nums ${report.netProfit < 0 ? "text-brand-danger" : "text-brand-text"}`}>
              {money(report.netProfit)}
            </p>
            {previous && previousNet !== null && (
              <p className="mt-1.5 text-sm tabular-nums text-brand-muted">{comparison(report.netProfit, previousNet, previous.label, money)}</p>
            )}
          </div>
          <dl className="space-y-1.5 text-sm">
            {[
              ["Masuk", report.totalIncome],
              ["Keluar", report.totalExpense],
              ["Belum dibayar klien", report.pendingReceivables],
            ].map(([name, amount]) => (
              <div key={name} className="flex justify-between gap-4 border-b border-brand-border pb-1.5">
                <dt className="text-brand-muted">{name}</dt>
                <dd className="font-semibold tabular-nums text-brand-text">{money(Number(amount))}</dd>
              </div>
            ))}
          </dl>
        </section>

        <div className="grid gap-5 @5xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
          <Card>
            <CardHeader
              title="Masuk dan keluar per bulan"
              subtitle={`${monthName(months[0].month)} sampai ${monthName(months[months.length - 1].month)}`}
            />
            <FinancialChart data={months} currency={currency} />
          </Card>
          <Card>
            <CardHeader title="Perkiraan ke depan" subtitle="Invoice terbuka dan jadwal rutin, belum termasuk proyek baru." />
            <ul className="divide-y divide-brand-border">
              {projection.rows.map((row) => (
                <li key={row.month} className="py-3">
                  <p className="flex items-baseline justify-between gap-4">
                    <span className="text-brand-text">{monthName(row.month)}</span>
                    <span className={`font-semibold tabular-nums ${row.net < 0 ? "text-brand-danger" : "text-brand-text"}`}>
                      {money(row.net)}
                    </span>
                  </p>
                  <p className="text-sm tabular-nums text-brand-muted">
                    Masuk {money(row.incoming)}, keluar {money(row.outgoing)}
                  </p>
                </li>
              ))}
            </ul>
            {!projection.hasSchedules && (
              <div className="mt-2 space-y-3 text-sm text-brand-muted">
                <p>Biaya rutin belum diisi, jadi angka keluar masih nol.</p>
                <LinkButton href="/recurring" size="sm" variant="outline">
                  Isi biaya rutin
                </LinkButton>
              </div>
            )}
          </Card>
        </div>

        <div className="grid gap-x-10 gap-y-8 @3xl:grid-cols-3">
          <section>
            <CardHeader title="Sumber uang masuk" />
            <Breakdown rows={report.incomeByCategory} currency={currency} tone="in" empty="Belum ada uang masuk di periode ini." />
          </section>
          <section>
            <CardHeader title="Uang keluar untuk apa" />
            <Breakdown rows={report.expenseByCategory} currency={currency} tone="out" empty="Belum ada biaya di periode ini." />
          </section>
          <section>
            <CardHeader title="Klien pembayar terbesar" />
            <Breakdown
              rows={report.topClients.map((client) => ({ name: client.name, value: client.total }))}
              currency={currency}
              tone="in"
              empty="Belum ada invoice yang dibayar di periode ini."
            />
          </section>
        </div>

        <section aria-label="Transaksi" className="@container">
          <CardHeader title="Transaksi" subtitle={label} />
          <TransactionList transactions={report.transactions} />
        </section>
      </div>
    </div>
  );
}
