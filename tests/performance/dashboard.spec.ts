import { expect, test } from "@playwright/test";
import { prisma } from "../../lib/db/prisma";
import { assertTestDatabase } from "../helpers/database";

test("dashboard loads under 2000ms p95 with 500 synthetic projects and 500 invoices", async ({
  page,
  context,
}) => {
  assertTestDatabase();
  await prisma.rateLimit.deleteMany();
  const request = context.request;
  const tag = crypto.randomUUID().slice(0, 8);

  const login = await request.post("/api/auth/login", {
    data: { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD },
  });
  expect(login.status()).toBe(200);

  const client = await prisma.client.create({
    data: { name: `Perf Client ${tag}`, email: `perf-${tag}@example.test` },
  });

  try {
    const projectRows = Array.from({ length: 500 }, (_, i) => ({
      id: crypto.randomUUID(),
      clientId: client.id,
      name: `Perf Project ${i} ${tag}`,
      status: i % 3 === 0 ? ("IN_PROGRESS" as const) : ("COMPLETED" as const),
      value: 100000,
      currency: "IDR",
    }));
    await prisma.project.createMany({ data: projectRows });

    const invoiceRows = Array.from({ length: 500 }, (_, i) => ({
      clientId: client.id,
      projectId: projectRows[i].id,
      number: `INV-PERF-${tag}-${String(i).padStart(3, "0")}`,
      items: [{ description: "Work", quantity: 1, rate: 100000, amount: 100000 }],
      subtotal: 100000,
      total: 100000,
      currency: "IDR",
      status: i % 2 === 0 ? ("UNPAID" as const) : ("PAID" as const),
      dueDate: new Date("2026-12-30T00:00:00Z"),
      paidAt: i % 2 === 0 ? null : new Date("2026-12-15T00:00:00Z"),
    }));
    await prisma.invoice.createMany({ data: invoiceRows });

    // Cold start navigation (excluded from warm p95)
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page.getByText("Proyek Aktif", { exact: true })).toBeVisible();
    await expect(page.getByText("...", { exact: true })).toHaveCount(0);

    const durations: number[] = [];
    for (let i = 0; i < 10; i++) {
      const t0 = Date.now();
      await page.goto("/", { waitUntil: "domcontentloaded" });
      await expect(page.getByText("Proyek Aktif", { exact: true })).toBeVisible();
      await expect(page.getByText("...", { exact: true })).toHaveCount(0);
      durations.push(Date.now() - t0);
    }

    durations.sort((a, b) => a - b);
    const median = durations[Math.floor(durations.length / 2)];
    const p95 = durations[Math.min(durations.length - 1, Math.ceil(durations.length * 0.95) - 1)];
    console.log(`Dashboard perf (500 projects, 500 invoices): median=${median}ms p95=${p95}ms`);
    expect(p95).toBeLessThan(2000);
  } finally {
    await prisma.invoice.deleteMany({ where: { clientId: client.id } });
    await prisma.project.deleteMany({ where: { clientId: client.id } });
    await prisma.client.delete({ where: { id: client.id } });
    await prisma.$disconnect();
  }
});
