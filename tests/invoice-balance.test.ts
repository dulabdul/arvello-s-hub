import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateBalance,
  parseAmountToMinor,
  parseReceivedOn,
  classifyReceiptLabel,
  BalanceError,
} from "../lib/services/invoice/balance";

test("calculateBalance handles IDR 2,000,000 DP 500,000 + settlement 1,500,000 and USD 10.01 (3.33 + 6.68)", () => {
  const initial = calculateBalance(2_000_000, 0);
  assert.deepEqual(initial, {
    totalMinor: 2_000_000,
    paidMinor: 0,
    remainingMinor: 2_000_000,
    paymentState: "UNPAID",
  });

  const afterDp = calculateBalance(2_000_000, 500_000);
  assert.deepEqual(afterDp, {
    totalMinor: 2_000_000,
    paidMinor: 500_000,
    remainingMinor: 1_500_000,
    paymentState: "PARTIAL",
  });

  const afterFinal = calculateBalance(2_000_000, 2_000_000);
  assert.deepEqual(afterFinal, {
    totalMinor: 2_000_000,
    paidMinor: 2_000_000,
    remainingMinor: 0,
    paymentState: "PAID",
  });

  // USD 10.01 = 1001 cents; 3.33 = 333 cents; 6.68 = 668 cents
  const usdTotal = parseAmountToMinor(10.01, "USD");
  const usdDp = parseAmountToMinor(3.33, "USD");
  const usdFinal = parseAmountToMinor(6.68, "USD");
  assert.equal(usdTotal, 1001);
  assert.equal(usdDp, 333);
  assert.equal(usdFinal, 668);

  const usdPartial = calculateBalance(usdTotal, usdDp);
  assert.equal(usdPartial.remainingMinor, 668);
  assert.equal(usdPartial.paymentState, "PARTIAL");

  const usdPaid = calculateBalance(usdTotal, usdDp + usdFinal);
  assert.equal(usdPaid.remainingMinor, 0);
  assert.equal(usdPaid.paymentState, "PAID");
});

test("calculateBalance and parseAmountToMinor reject negative, overpayment, IDR decimals, and USD sub-cents", () => {
  assert.throws(() => calculateBalance(-1, 0), BalanceError);
  assert.throws(() => calculateBalance(1000, -1), BalanceError);
  assert.throws(() => calculateBalance(1000, 1001), BalanceError);
  assert.throws(() => calculateBalance(1000.5, 0), BalanceError);

  assert.throws(() => parseAmountToMinor(100.5, "IDR"), BalanceError);
  assert.throws(() => parseAmountToMinor(10.005, "USD"), BalanceError);
  assert.throws(() => parseAmountToMinor(-5, "USD"), BalanceError);
  assert.throws(() => parseAmountToMinor(Number.NaN, "IDR"), BalanceError);
});

test("parseReceivedOn converts WIB YYYY-MM-DD to UTC start of WIB day and rejects impossible or future dates", () => {
  // 2027-01-01 WIB = 2026-12-31T17:00:00.000Z
  const nowAfter = new Date("2027-01-02T00:00:00.000Z");
  const jan1Wib = parseReceivedOn("2027-01-01", nowAfter);
  assert.equal(jan1Wib.toISOString(), "2026-12-31T17:00:00.000Z");

  // Same WIB day is allowed
  const sameWibDay = new Date("2026-12-31T18:00:00.000Z"); // 2027-01-01 01:00 WIB
  assert.equal(parseReceivedOn("2027-01-01", sameWibDay).toISOString(), "2026-12-31T17:00:00.000Z");

  // Future WIB date rejected
  const dec31Wib = new Date("2026-12-31T16:59:59.000Z"); // 2026-12-31 23:59:59 WIB
  assert.throws(() => parseReceivedOn("2027-01-01", dec31Wib), BalanceError);

  // Impossible dates rejected
  assert.throws(() => parseReceivedOn("2026-02-30", nowAfter), BalanceError);
  assert.throws(() => parseReceivedOn("2026-13-01", nowAfter), BalanceError);
  assert.throws(() => parseReceivedOn("not-a-date", nowAfter), BalanceError);
});

test("classifyReceiptLabel labels DP, Cicilan, and Pelunasan accurately", () => {
  assert.equal(classifyReceiptLabel(0, 500_000, 2_000_000), "DP");
  assert.equal(classifyReceiptLabel(1, 750_000, 2_000_000), "Cicilan");
  assert.equal(classifyReceiptLabel(1, 2_000_000, 2_000_000), "Pelunasan");
  assert.equal(classifyReceiptLabel(0, 2_000_000, 2_000_000), "Pelunasan");
});
