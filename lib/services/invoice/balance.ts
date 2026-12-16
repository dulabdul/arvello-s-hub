import {
  currencyDecimals,
  fromMinorUnits,
  getWibParts,
} from "@/lib/services/finance/reportExport";

export type PaymentState = "UNPAID" | "PARTIAL" | "PAID";

export interface Balance {
  totalMinor: number;
  paidMinor: number;
  remainingMinor: number;
  paymentState: PaymentState;
}

export class BalanceError extends Error {
  constructor(
    public status: 400 | 409,
    message: string,
  ) {
    super(message);
    this.name = "BalanceError";
  }
}

export function assertSafeMinorInt(value: number, label: string): number {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new BalanceError(400, `${label} harus berupa bilangan bulat non-negatif yang valid.`);
  }
  return value;
}

export function parseAmountToMinor(amount: number, currency: string): number {
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount < 0) {
    throw new BalanceError(400, "Nominal harus berupa angka non-negatif yang valid.");
  }
  const decimals = currencyDecimals(currency);
  const factor = 10 ** decimals;
  const scaled = amount * factor;
  const rounded = Math.round(scaled);
  if (Math.abs(scaled - rounded) > 1e-6 || !Number.isSafeInteger(rounded)) {
    throw new BalanceError(
      400,
      decimals === 0
        ? `Nominal ${currency.toUpperCase()} tidak boleh memiliki angka desimal.`
        : `Nominal ${currency.toUpperCase()} maksimal ${decimals} angka di belakang koma.`,
    );
  }
  return rounded;
}

export function minorToAmount(minor: number, currency: string): number {
  assertSafeMinorInt(minor, "Nominal");
  return fromMinorUnits(minor, currency);
}

export function calculateBalance(totalMinor: number, paidMinor: number): Balance {
  assertSafeMinorInt(totalMinor, "Total invoice");
  assertSafeMinorInt(paidMinor, "Total pembayaran");
  if (paidMinor > totalMinor) {
    throw new BalanceError(409, "Total pembayaran melebihi nilai invoice.");
  }
  const remainingMinor = totalMinor - paidMinor;
  const paymentState: PaymentState =
    remainingMinor === 0 && totalMinor > 0
      ? "PAID"
      : paidMinor > 0
        ? "PARTIAL"
        : totalMinor === 0
          ? "PAID"
          : "UNPAID";

  return {
    totalMinor,
    paidMinor,
    remainingMinor,
    paymentState,
  };
}

export function parseReceivedOn(day: string, now = new Date()): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day.trim());
  if (!match) {
    throw new BalanceError(400, "Format tanggal penerimaan harus YYYY-MM-DD.");
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const date = Number(match[3]);

  // Verify calendar validity without rollover (e.g. reject 2026-02-30)
  const probe = new Date(Date.UTC(year, month - 1, date));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== date
  ) {
    throw new BalanceError(400, "Tanggal penerimaan tidak valid.");
  }

  const nowWib = getWibParts(now);
  const requestedOrd = year * 10000 + month * 100 + date;
  const todayOrd = nowWib.year * 10000 + nowWib.month * 100 + nowWib.day;
  if (requestedOrd > todayOrd) {
    throw new BalanceError(400, "Tanggal penerimaan tidak boleh di masa depan (WIB).");
  }

  // Start of WIB day (00:00:00 WIB = 17:00:00 UTC previous calendar day)
  return new Date(Date.UTC(year, month - 1, date, -7, 0, 0, 0));
}

export function classifyReceiptLabel(
  index: number,
  cumulativeMinorAfter: number,
  totalMinor: number,
): "DP" | "Cicilan" | "Pelunasan" {
  if (cumulativeMinorAfter >= totalMinor) {
    return "Pelunasan";
  }
  return index === 0 ? "DP" : "Cicilan";
}
