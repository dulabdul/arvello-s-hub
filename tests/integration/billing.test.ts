import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { businessProfileKey, getBusinessProfile } from "../../lib/db/business";
import { prisma } from "../../lib/db/prisma";
import { DEFAULT_BUSINESS_PROFILE } from "../../lib/business";
import {
  createDueRecurringDrafts,
  draftFromHours,
  draftFromMilestone,
  draftFromRecurring,
  recordRecurringExpense,
} from "../../lib/services/billing/drafts";
import { getCashFlowProjection } from "../../lib/services/billing/projection";
import { deleteInvoice, setInvoiceStatus, updateDraftInvoice } from "../../lib/services/invoice/payment";
import { assertTestDatabase, removeClients } from "../helpers/database";

const NOW = new Date("2026-12-29T03:00:00.000Z");

async function setup(currency = "IDR") {
  assertTestDatabase();
  const client = await prisma.client.create({ data: { name: `Billing ${randomUUID()}` } });
  const project = await prisma.project.create({
    data: { clientId: client.id, name: "Proyek Uji", currency, contractType: "HOURLY", hourlyRate: 100, value: 1000 },
  });
  return { client, project };
}

test("a finished milestone becomes one draft, and deleting the draft makes it billable again", async () => {
  const { client, project } = await setup();
  try {
    const task = await prisma.task.create({
      data: { projectId: project.id, title: "Termin 1", milestone: true, amount: 400, done: false },
    });
    await assert.rejects(draftFromMilestone(project.id, task.id, NOW), { status: 409 });
    await prisma.task.update({ where: { id: task.id }, data: { done: true } });

    const attempts = await Promise.allSettled([
      draftFromMilestone(project.id, task.id, NOW),
      draftFromMilestone(project.id, task.id, NOW),
    ]);
    assert.equal(attempts.filter((attempt) => attempt.status === "fulfilled").length, 1);
    const [invoice, ...others] = await prisma.invoice.findMany({ where: { projectId: project.id } });
    assert.equal(others.length, 0);
    assert.equal(invoice.status, "DRAFT");
    assert.equal(invoice.total, 400);

    await deleteInvoice(invoice.id);
    assert.equal((await prisma.task.findUniqueOrThrow({ where: { id: task.id } })).invoiceId, null);
    await draftFromMilestone(project.id, task.id, NOW);
  } finally {
    await removeClients([client.id]);
  }
});

test("unbilled hours become a draft in the project currency and are billed once", async () => {
  const { client, project } = await setup("USD");
  try {
    await prisma.timeEntry.createMany({
      data: [90, 45].map((minutes) => ({ projectId: project.id, date: new Date("2026-12-20"), minutes })),
    });
    const invoice = await draftFromHours(project.id, NOW);
    assert.equal(invoice.currency, "USD");
    assert.equal(invoice.total, 225);
    await assert.rejects(draftFromHours(project.id, NOW), { status: 409 });
  } finally {
    await removeClients([client.id]);
  }
});

test("a due schedule creates one draft per period and keeps the month-end day", async () => {
  const { client, project } = await setup();
  try {
    const item = await prisma.recurringItem.create({
      data: {
        type: "INCOME",
        title: "Pemeliharaan",
        amount: 500,
        intervalMonths: 2,
        nextDate: new Date("2026-12-31"),
        dayOfMonth: 31,
        dueInDays: 7,
        projectId: project.id,
      },
    });
    await createDueRecurringDrafts(NOW);
    assert.equal(await prisma.invoice.count({ where: { projectId: project.id } }), 0);

    const newYear = new Date("2026-12-31T03:00:00.000Z");
    await createDueRecurringDrafts(newYear);
    await createDueRecurringDrafts(newYear);
    const [invoice, ...others] = await prisma.invoice.findMany({ where: { projectId: project.id } });
    assert.equal(others.length, 0);
    assert.equal(invoice.dueDate.toISOString().slice(0, 10), "2027-01-07");
    const moved = await prisma.recurringItem.findUniqueOrThrow({ where: { id: item.id } });
    assert.equal(moved.nextDate.toISOString().slice(0, 10), "2027-02-28");

    await draftFromRecurring(item.id);
    const again = await prisma.recurringItem.findUniqueOrThrow({ where: { id: item.id } });
    assert.equal(again.nextDate.toISOString().slice(0, 10), "2027-04-30");
  } finally {
    await removeClients([client.id]);
  }
});

test("a recurring expense is recorded once per period", async () => {
  assertTestDatabase();
  const title = `Biaya ${randomUUID()}`;
  const item = await prisma.recurringItem.create({
    data: { type: "EXPENSE", title, amount: 75, nextDate: new Date("2026-01-15"), dayOfMonth: 15 },
  });
  try {
    const attempts = await Promise.allSettled([recordRecurringExpense(item.id), recordRecurringExpense(item.id)]);
    const recorded = await prisma.transaction.count({ where: { description: title } });
    assert.equal(recorded, attempts.filter((attempt) => attempt.status === "fulfilled").length);
    const { nextDate } = await prisma.recurringItem.findUniqueOrThrow({ where: { id: item.id } });
    assert.equal(nextDate.getUTCMonth(), recorded);
  } finally {
    await prisma.transaction.deleteMany({ where: { description: title } });
    await prisma.recurringItem.delete({ where: { id: item.id } });
  }
});

test("only a draft can be edited, and an issued invoice enters the projection", async () => {
  const { client, project } = await setup();
  try {
    const task = await prisma.task.create({
      data: { projectId: project.id, title: "Termin", milestone: true, amount: 400, done: true },
    });
    const draft = await draftFromMilestone(project.id, task.id, NOW);
    const content = {
      items: [{ id: "1", description: "Revisi", quantity: 2, rate: 300 }],
      tax: 0,
      discount: 100,
      status: "DRAFT" as const,
      dueDate: new Date("2027-01-10"),
    };
    await updateDraftInvoice(draft.id, content);
    const edited = await prisma.invoice.findUniqueOrThrow({ where: { id: draft.id } });
    assert.equal(edited.total, 500);

    const total = async () => (await getCashFlowProjection("IDR", 12)).rows.reduce((sum, month) => sum + month.incoming, 0);
    const before = await total();
    await setInvoiceStatus(draft.id, "UNPAID");
    assert.equal(await total(), before + 500);
    await assert.rejects(updateDraftInvoice(draft.id, content), { status: 409 });
  } finally {
    await removeClients([client.id]);
  }
});

test("a broken business profile falls back to the default", async () => {
  assertTestDatabase();
  const previous = await prisma.setting.findUnique({ where: { key: businessProfileKey } });
  const store = (value: string) =>
    prisma.setting.upsert({ where: { key: businessProfileKey }, create: { key: businessProfileKey, value }, update: { value } });
  try {
    await store(JSON.stringify({ ...DEFAULT_BUSINESS_PROFILE, name: "Usaha Uji" }));
    assert.equal((await getBusinessProfile()).name, "Usaha Uji");
    await store("{rusak");
    assert.deepEqual(await getBusinessProfile(), DEFAULT_BUSINESS_PROFILE);
  } finally {
    if (previous) await store(previous.value);
    else await prisma.setting.deleteMany({ where: { key: businessProfileKey } });
  }
});
