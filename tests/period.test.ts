import assert from "node:assert/strict";
import test from "node:test";
import { isDateRange, resolvePeriod } from "../lib/services/finance/period";

const now = new Date("2026-12-29T03:00:00Z");
const days = (period: ReturnType<typeof resolvePeriod>) => [period.from, period.to];
const previous = (key: string, at = now) => resolvePeriod({ period: key }, at).previous?.label;

test("each preset covers the calendar days its name promises", () => {
  assert.deepEqual(days(resolvePeriod({ period: "this_month" }, now)), ["2026-12-01", "2026-12-31"]);
  assert.deepEqual(days(resolvePeriod({ period: "last_month" }, now)), ["2026-11-01", "2026-11-30"]);
  assert.deepEqual(days(resolvePeriod({ period: "last_3_months" }, now)), ["2026-10-01", "2026-12-31"]);
  assert.deepEqual(days(resolvePeriod({ period: "this_year" }, now)), ["2026-01-01", "2026-12-31"]);
  assert.deepEqual(days(resolvePeriod({ period: "last_year" }, now)), ["2025-01-01", "2025-12-31"]);
  assert.equal(resolvePeriod({}, now).key, "all");

  const november = resolvePeriod({ period: "last_month" }, now);
  assert.equal(november.label, "November 2026");
  assert.equal(november.start.toISOString(), "2026-10-31T17:00:00.000Z");
  assert.equal(november.endExclusive.toISOString(), "2026-11-30T17:00:00.000Z");
});

test("a running period is compared with the same days, a finished one in full", () => {
  assert.equal(previous("this_month"), "1 sampai 29 Nov 2026");
  assert.equal(previous("this_year"), "1 Jan sampai 29 Des 2025");
  assert.equal(previous("last_3_months"), "1 Jul sampai 29 Sep 2026");
  assert.equal(previous("last_month"), "Oktober 2026");
  assert.equal(previous("last_year"), "tahun 2024");
  assert.equal(previous("all"), undefined);
});

test("shorter months and the last day of a month stay inside the calendar", () => {
  assert.equal(previous("this_month", new Date("2027-03-30T03:00:00Z")), "Februari 2027");
  assert.equal(previous("this_month", new Date("2026-11-30T03:00:00Z")), "Oktober 2026");
  assert.equal(previous("this_year", new Date("2028-02-29T03:00:00Z")), "1 Jan sampai 28 Feb 2027");
});

test("the year turns at midnight in Jakarta", () => {
  assert.deepEqual(days(resolvePeriod({ period: "last_year" }, new Date("2026-12-31T17:30:00Z"))), ["2026-01-01", "2026-12-31"]);
  assert.deepEqual(days(resolvePeriod({ period: "this_month" }, new Date("2026-12-31T16:59:00Z"))), ["2026-12-01", "2026-12-31"]);
});

test("a custom range includes both days and is compared with the days before it", () => {
  const period = resolvePeriod({ period: "custom", from: "2026-11-11", to: "2026-11-20" }, now);
  assert.equal(period.label, "11 sampai 20 Nov 2026");
  assert.equal(period.endExclusive.getTime() - period.start.getTime(), 10 * 86_400_000);
  assert.equal(period.previous?.label, "1 sampai 10 Nov 2026");
  assert.equal(resolvePeriod({ period: "custom", from: "2026-11-11", to: "2026-11-11" }, now).label, "11 Nov 2026");
  assert.equal(resolvePeriod({ period: "custom", from: "2025-12-30", to: "2026-01-02" }, now).label, "30 Des 2025 sampai 2 Jan 2026");
});

test("an unusable range falls back to all time", () => {
  for (const [from, to] of [["2026-12-02", "2026-12-01"], ["2026-02-30", "2026-03-01"], ["2026-12-01", ""], ["x", "y"], ["0001-01-01", "2026-01-01"]]) {
    assert.equal(isDateRange(from, to), false, `${from} ${to}`);
    assert.equal(resolvePeriod({ period: "custom", from, to }, now).key, "all");
  }
  assert.equal(resolvePeriod({ period: "constructor" }, now).key, "all");
});
