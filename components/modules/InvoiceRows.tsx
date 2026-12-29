import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { formatDate } from "@/lib/dates";
import { formatCurrency } from "@/lib/services/invoice/calculator";
import type { EnrichedInvoiceBalance } from "@/lib/services/invoice/balanceQuery";
import { invoiceBadge, type InvoiceStatus } from "@/types/status";

interface InvoiceRow {
  id: string;
  number: string;
  status: InvoiceStatus;
  total: number;
  currency: string;
  dueDate: Date;
  balance: EnrichedInvoiceBalance;
}

/** Compact invoice list for detail pages. */
export function InvoiceRows({ invoices, empty }: { invoices: InvoiceRow[]; empty: string }) {
  if (invoices.length === 0) return <p className="py-4 text-sm text-brand-muted">{empty}</p>;
  return (
    <ul className="divide-y divide-brand-border">
      {invoices.map((invoice) => {
        const status = invoiceBadge({
          status: invoice.status,
          overdue: invoice.balance.overdue,
          partial: invoice.balance.paymentState === "PARTIAL",
        });
        return (
          <li key={invoice.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-3">
            <div className="min-w-0">
              <Link
                href={`/invoices?invoiceId=${invoice.id}`}
                className="font-medium tabular-nums text-brand-text underline-offset-4 hover:text-brand-primary hover:underline"
              >
                {invoice.number}
              </Link>
              <p className="text-sm text-brand-muted">Jatuh tempo {formatDate(invoice.dueDate)}</p>
            </div>
            <div className="text-right">
              <p className="font-semibold tabular-nums text-brand-text">{formatCurrency(invoice.total, invoice.currency)}</p>
              <Badge tone={status.tone}>{status.label}</Badge>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
