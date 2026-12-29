import test from "node:test";
import assert from "node:assert/strict";
import { addDays, daysUntil, relativeDay, wibDate } from "../lib/dates";
import { addMonths, projectCashFlow } from "../lib/services/billing/schedule";
import { invoiceReminderMessage, whatsappNumber, whatsappUrl } from "../lib/whatsapp";

test("calendar dates follow WIB, not UTC", () => {
  assert.equal(wibDate("2026-12-31T17:30:00.000Z"), "2027-01-01");
  assert.equal(addDays("2026-12-29", 7), "2027-01-05");
  assert.equal(daysUntil("2027-01-05", "2026-12-29"), 7);
  assert.notEqual(relativeDay("2026-12-28", "2026-12-29"), relativeDay("2026-12-30", "2026-12-29"));
});

test("monthly schedules keep their day after a short month", () => {
  const february = addMonths("2027-01-31", 1, 31);
  assert.equal(february, "2027-02-28");
  assert.equal(addMonths(february, 1, 31), "2027-03-31");
  assert.equal(addMonths("2026-12-15", 12, 15), "2027-12-15");
});

test("projection puts overdue invoices in this month and repeats schedules", () => {
  const rows = projectCashFlow({
    today: "2026-12-29",
    months: 3,
    receivables: [
      { dueDate: "2026-11-01", amount: 100 },
      { dueDate: "2027-01-10", amount: 200 },
      { dueDate: "2027-09-10", amount: 999 },
    ],
    recurring: [
      { type: "EXPENSE", amount: 10, nextDate: "2027-01-05", intervalMonths: 1, dayOfMonth: 5, dueInDays: 0 },
      { type: "INCOME", amount: 50, nextDate: "2027-01-28", intervalMonths: 12, dayOfMonth: 28, dueInDays: 7 },
    ],
  });
  assert.deepEqual(rows, [
    { month: "2026-12", incoming: 100, outgoing: 0, net: 100 },
    { month: "2027-01", incoming: 200, outgoing: 10, net: 190 },
    { month: "2027-02", incoming: 50, outgoing: 10, net: 40 },
  ]);
});

test("WhatsApp numbers are normalized to the Indonesian country code", () => {
  assert.equal(whatsappNumber("0812-3456-7890"), "6281234567890");
  assert.equal(whatsappNumber("+62 812 3456 7890"), "6281234567890");
  assert.equal(whatsappNumber("81234567890"), "6281234567890");
  assert.equal(whatsappNumber("123"), null);
  assert.equal(whatsappNumber(null), null);
  assert.equal(whatsappUrl("", "a & b"), "https://wa.me/?text=a%20%26%20b");
});

test("invoice reminder states the remaining amount, not the total", () => {
  const message = invoiceReminderMessage({
    clientName: "Klien Uji",
    number: "INV-1",
    projectName: "Proyek Uji",
    remaining: 1_500_000,
    currency: "IDR",
    dueDate: "2026-12-20",
    overdue: true,
  });
  assert.match(message, /1\.500\.000/);
  assert.match(message, /lewat jatuh tempo/);
});
