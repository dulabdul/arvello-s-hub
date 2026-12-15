import test from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../lib/db/prisma";
import { setInvoiceStatus } from "../../lib/services/invoice/payment";
import { getPeriodReport, getWibMonthRange, getWibYearRange } from "../../lib/services/finance/reports";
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

    // Invoice payment then cancellation reflected in current year report
    const inv = await prisma.invoice.create({
      data: {
        clientId: client.id,
        projectId: project.id,
        number: `INV-RPT-${tag.slice(0, 8)}`,
        items: [{ description: "Work", quantity: 1, rate: 75000, amount: 75000 }],
        subtotal: 75000,
        total: 75000,
        currency: "IDR",
        status: "UNPAID",
        dueDate: new Date(),
      },
    });
    const yearNow = getWibYearRange(new Date(Date.now() + 7 * 3600_000).getUTCFullYear());
    const beforePay = await getPeriodReport(yearNow.start, yearNow.endExclusive, "IDR");
    await setInvoiceStatus(inv.id, "PAID");
    const afterPay = await getPeriodReport(yearNow.start, yearNow.endExclusive, "IDR");
    assert.equal(afterPay.totalIncome, beforePay.totalIncome + 75000);
    await setInvoiceStatus(inv.id, "UNPAID");
    const afterCancel = await getPeriodReport(yearNow.start, yearNow.endExclusive, "IDR");
    assert.equal(afterCancel.totalIncome, beforePay.totalIncome);
  } finally {
    await prisma.transaction.deleteMany({ where: { id: { in: txIds } } });
    await prisma.client.delete({ where: { id: client.id } });
  }
});
