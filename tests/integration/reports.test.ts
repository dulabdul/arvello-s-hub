import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { prisma } from "../../lib/db/prisma";
import { recordPayment, voidPayment } from "../../lib/services/invoice/payment";
import { getNetProfit, getPeriodReport, getWibMonthRange } from "../../lib/services/finance/reports";
import { assertTestDatabase } from "../helpers/database";

test("period report respects WIB boundaries, separates IDR/USD, and reflects cancellations", async () => {
  assertTestDatabase();
  const tag = crypto.randomUUID();
  const client = await prisma.client.create({
    data: { name: `Report Client ${tag}`, email: `${tag}@example.test` },
  });
  const project = await prisma.project.create({
    data: { clientId: client.id, name: `Report Project ${tag}` },
  });

  // 2026-12-31 23:59:59 WIB === 2026-12-31T16:59:59.000Z (still Dec 2026 WIB)
  const endOfDecWib = new Date("2026-12-31T16:59:59.000Z");
  // 2027-01-01 00:00:00 WIB === 2026-12-31T17:00:00.000Z (Jan 2027 WIB!)
  const startOf2027Wib = new Date("2026-12-31T17:00:00.000Z");

  const txIds: string[] = [];
  try {
    const t1 = await prisma.transaction.create({
      data: {
        type: "INCOME",
        amount: 125000,
        currency: "IDR",
        category: "Pembayaran Invoice",
        description: `Dec end WIB ${tag}`,
        date: endOfDecWib,
      },
    });
    const t2 = await prisma.transaction.create({
      data: {
        type: "EXPENSE",
        amount: 25000,
        currency: "IDR",
        category: "Hosting",
        description: `Dec expense ${tag}`,
        date: new Date("2026-12-10T02:00:00.000Z"),
      },
    });
    const t3 = await prisma.transaction.create({
      data: {
        type: "INCOME",
        amount: 10,
        currency: "USD",
        category: "Pembayaran Invoice",
        description: `Dec USD ${tag}`,
        date: endOfDecWib,
      },
    });
    const t4 = await prisma.transaction.create({
      data: {
        type: "INCOME",
        amount: 50000,
        currency: "IDR",
        category: "Pembayaran Invoice",
        description: `Jan 2027 WIB ${tag}`,
        date: startOf2027Wib,
      },
    });
    txIds.push(t1.id, t2.id, t3.id, t4.id);

    const decRange = getWibMonthRange(2026, 12);
    const decIdr = await getPeriodReport(decRange.start, decRange.endExclusive, "IDR");
    const decIdrTagged = decIdr.transactions.filter((t) => t.description?.includes(tag));
    assert.equal(decIdrTagged.length, 2);
    assert.equal(decIdr.totalIncome, 125000);
    assert.equal(decIdr.totalExpense, 25000);
    assert.equal(decIdr.netProfit, 100000);

    assert.equal(await getNetProfit(decRange.start, decRange.endExclusive, "IDR"), decIdr.netProfit);
    assert.ok(decIdr.monthlyData.length >= 6 && decIdr.monthlyData.length <= 12);
    assert.deepEqual(decIdr.monthlyData.filter((month) => month.inPeriod).map(({ month, income, expense }) => ({ month, income, expense })), [
      { month: "2026-12", income: 125000, expense: 25000 },
    ]);

    // December has income and costs outside 15 Nov to 9 Dec, which the report months must leave out.
    const clipped = await getPeriodReport(new Date("2026-11-14T17:00:00Z"), new Date("2026-12-09T17:00:00Z"), "IDR");
    assert.equal(clipped.periodMonths.length, 2);
    assert.equal(clipped.periodMonths.reduce((sum, month) => sum + month.income, 0), clipped.totalIncome);
    assert.equal(clipped.periodMonths.reduce((sum, month) => sum + month.expense, 0), clipped.totalExpense);
    assert.ok(clipped.monthlyData.at(-1)!.income + clipped.monthlyData.at(-1)!.expense > clipped.periodMonths[1].income + clipped.periodMonths[1].expense);

    const decUsd = await getPeriodReport(decRange.start, decRange.endExclusive, "USD");
    assert.equal(decUsd.transactions.length, 1);
    assert.equal(decUsd.totalIncome, 10);
    assert.equal(decUsd.totalExpense, 0);
    assert.equal(decUsd.netProfit, 10);

    const jan2027Range = getWibMonthRange(2027, 1);
    const jan2027Idr = await getPeriodReport(jan2027Range.start, jan2027Range.endExclusive, "IDR");
    assert.equal(jan2027Idr.totalIncome, 50000);
    assert.equal(jan2027Idr.netProfit, 50000);

    const emptyRange = getWibMonthRange(2025, 6);
    const emptyReport = await getPeriodReport(emptyRange.start, emptyRange.endExclusive, "IDR");
    assert.equal(emptyReport.transactions.length, 0);
    assert.equal(emptyReport.totalIncome, 0);
    assert.equal(emptyReport.totalExpense, 0);
    assert.equal(emptyReport.netProfit, 0);

    // DP in Dec 2026 WIB + Settlement in Jan 2027 WIB + voided receipt excluded
    const inv = await prisma.invoice.create({
      data: {
        clientId: client.id,
        projectId: project.id,
        number: `INV-RPT-${tag.slice(0, 8)}`,
        items: [{ description: "Work", quantity: 1, rate: 2_000_000, amount: 2_000_000 }],
        subtotal: 2_000_000,
        total: 2_000_000,
        currency: "IDR",
        status: "UNPAID",
        dueDate: new Date("2027-01-31T00:00:00Z"),
      },
    });
    const decReportBefore = await getPeriodReport(decRange.start, decRange.endExclusive, "IDR");
    const janReportBefore = await getPeriodReport(jan2027Range.start, jan2027Range.endExclusive, "IDR");

    await recordPayment(
      inv.id,
      { amountMinor: 500_000, receivedOn: "2026-12-16", paymentKey: randomUUID(), note: "DP" },
      new Date("2027-01-10T00:00:00Z"),
    );
    const settle = await recordPayment(
      inv.id,
      { amountMinor: 1_500_000, receivedOn: "2027-01-05", paymentKey: randomUUID(), note: "Pelunasan" },
      new Date("2027-01-10T00:00:00Z"),
    );

    const decAfter = await getPeriodReport(decRange.start, decRange.endExclusive, "IDR");
    const janAfter = await getPeriodReport(jan2027Range.start, jan2027Range.endExclusive, "IDR");
    assert.equal(decAfter.totalIncome, decReportBefore.totalIncome + 500_000);
    assert.equal(janAfter.totalIncome, janReportBefore.totalIncome + 1_500_000);

    // Void settlement -> Jan income reverts, pendingReceivables reflects Rp1,500,000 remaining
    await voidPayment(inv.id, settle.paymentId, "Koreksi", new Date("2027-01-10T00:00:00Z"));
    const janAfterVoid = await getPeriodReport(jan2027Range.start, jan2027Range.endExclusive, "IDR");
    assert.equal(janAfterVoid.totalIncome, janReportBefore.totalIncome);
    assert.ok(janAfterVoid.pendingReceivables >= 1_500_000);
    assert.equal(await getNetProfit(jan2027Range.start, jan2027Range.endExclusive, "IDR"), janAfterVoid.netProfit);
  } finally {
    await prisma.transaction.deleteMany({ where: { id: { in: txIds } } });
    await prisma.transaction.deleteMany({ where: { invoice: { clientId: client.id } } });
    await prisma.invoice.deleteMany({ where: { clientId: client.id } });
    await prisma.project.deleteMany({ where: { clientId: client.id } });
    await prisma.client.delete({ where: { id: client.id } });
  }
});
