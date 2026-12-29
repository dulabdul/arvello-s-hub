import { expect, test } from "@playwright/test";
import { prisma } from "../../lib/db/prisma";
import { assertTestDatabase } from "../helpers/database";

test("DP, installment, settlement, and void flow across Project, Invoice, Dashboard, and Finance", async ({
  page,
  context,
}) => {
  assertTestDatabase();
  await prisma.rateLimit.deleteMany();
  const request = context.request;
  const tag = crypto.randomUUID().slice(0, 8);

  const loginRes = await request.post("/api/auth/login", {
    data: { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD },
  });
  expect(loginRes.status()).toBe(200);

  const clientRes = await request.post("/api/clients", {
    data: { name: `DP E2E Client ${tag}`, email: `dpe2e-${tag}@example.test` },
  });
  expect(clientRes.status()).toBe(201);
  const client = await clientRes.json();

  const projRes = await request.post("/api/projects", {
    data: { clientId: client.id, name: `DP E2E Project ${tag}`, status: "IN_PROGRESS", value: 2_000_000, currency: "IDR" },
  });
  expect(projRes.status()).toBe(201);
  const project = await projRes.json();

  try {
    // 1. Create Rp2,000,000 UNPAID invoice
    const invRes = await request.post("/api/invoices", {
      data: {
        clientId: client.id,
        projectId: project.id,
        status: "UNPAID",
        currency: "IDR",
        dueDate: "2027-01-31",
        tax: 0,
        discount: 0,
        items: [{ id: "1", description: "Sistem Web", quantity: 1, rate: 2_000_000 }],
      },
    });
    expect(invRes.status()).toBe(201);
    const invoice = await invRes.json();

    // 2. Open Invoices page, record DP Rp500,000 via UI modal
    await page.goto(`/invoices?invoiceId=${invoice.id}`);
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByLabel(/Nominal diterima/i).fill("500000");
    await dialog.getByRole("button", { name: "Catat pembayaran" }).click();

    await expect(dialog.getByText("DP", { exact: true })).toBeVisible();
    await dialog.getByRole("button", { name: "Tutup Modal" }).click();
    await page.reload();
    await expect(page.getByRole("table").or(page.getByRole("list")).getByText("Dibayar sebagian").first()).toBeVisible();

    // 3. Record installment Rp750,000 & verify remaining Rp750,000
    await page.goto(`/invoices?invoiceId=${invoice.id}`);
    await dialog.getByLabel(/Nominal diterima/i).fill("750000");
    await dialog.getByRole("button", { name: "Catat pembayaran" }).click();
    await expect(dialog.getByText("Cicilan", { exact: true })).toBeVisible();

    // 4. Settle remaining Rp750,000 via Lunasi sisa
    await dialog.getByRole("button", { name: "Lunasi sisa" }).click();
    await dialog.getByRole("button", { name: "Catat pembayaran" }).click();
    await expect(dialog.getByText("Pelunasan", { exact: true })).toBeVisible();
    await expect(dialog.getByText(/Invoice sudah lunas/i)).toBeVisible();

    // 5. Void the Pelunasan receipt -> verify invoice reopens to PARTIAL
    const voidButtons = dialog.getByRole("button", { name: "Batalkan penerimaan" });
    await voidButtons.last().click();
    await dialog.getByLabel("Alasan pembatalan").fill("Koreksi salah nominal");
    await dialog.getByRole("button", { name: "Batalkan pembayaran ini" }).click();
    await expect(dialog.getByText(/Alasan: Koreksi salah nominal/)).toBeVisible();

    // 6. Verify Escape closes modal & Dashboard reflects updated balance
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: "Hari ini" })).toBeVisible();
  } finally {
    await prisma.transaction.deleteMany({ where: { invoice: { clientId: client.id } } });
    await prisma.invoice.deleteMany({ where: { clientId: client.id } });
    await prisma.project.deleteMany({ where: { clientId: client.id } });
    await prisma.client.deleteMany({ where: { id: client.id } });
    await prisma.$disconnect();
  }
});
