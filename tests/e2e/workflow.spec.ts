import { expect, test } from "@playwright/test";
import { prisma } from "../../lib/db/prisma";
import { encrypt, sessionCookie } from "../../lib/auth";
import { wibDate } from "../../lib/dates";
import { assertTestDatabase, removeClients } from "../helpers/database";

test.beforeEach(async ({ baseURL, context }) => {
  assertTestDatabase();
  await context.addCookies([
    { url: baseURL!, name: sessionCookie, value: await encrypt({ user: { email: process.env.ADMIN_EMAIL! } }) },
  ]);
});

test("client to project to milestone draft, through the screens only", async ({ page }) => {
  const tag = crypto.randomUUID().slice(0, 8);
  const name = `Alur ${tag}`;
  try {
    await page.goto("/clients");
    await page.getByRole("button", { name: "Klien baru" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Nama kontak").fill(name);
    await dialog.getByLabel("Nomor WhatsApp").fill("0812 3456 7890");
    await dialog.getByRole("button", { name: "Simpan klien" }).click();
    await expect(dialog).toHaveCount(0);

    await page.getByRole("link", { name }).click();
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
    await expect(page.getByRole("link", { name: "Buka WhatsApp" })).toHaveAttribute("href", /wa\.me\/6281234567890/);
    await page.getByRole("link", { name: "Buat proyek" }).click();

    await dialog.getByLabel("Nama proyek").fill(`Proyek ${tag}`);
    await expect(dialog.getByLabel("Klien")).toHaveValue(/.+/);
    await dialog.getByLabel("Cara bayar").selectOption("HOURLY");
    await dialog.getByLabel("Tarif per jam").fill("200000");
    await dialog.getByLabel("Perkiraan nilai proyek").fill("5000000");
    await dialog.getByRole("button", { name: "Simpan proyek" }).click();
    await expect(dialog).toHaveCount(0);

    await page.getByLabel(`Status Proyek ${tag}`).selectOption("IN_PROGRESS");
    await expect(page.getByText(`Proyek ${tag} dipindah ke Berjalan.`)).toBeVisible();
    await page.getByRole("link", { name: `Proyek ${tag}` }).click();
    await expect(page.getByRole("heading", { level: 1, name: `Proyek ${tag}` })).toBeVisible();

    await page.getByLabel("Tugas baru").fill("Desain awal");
    await page.getByLabel("Nilai termin (opsional)").fill("1500000");
    await page.getByRole("button", { name: "Tambah tugas" }).click();
    const task = page.getByRole("checkbox", { name: /Desain awal/ });
    await expect(task).toBeVisible();
    await task.click();
    await page.getByRole("button", { name: "Tagih termin" }).click();
    await expect(page.getByText(/^Draf INV.* dibuat/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Tagih termin" })).toHaveCount(0);

    await page.getByLabel("Lama (jam)").fill("1.5");
    await page.getByLabel("Mengerjakan apa (opsional)").fill("Rapat awal");
    await page.getByRole("button", { name: "Catat jam" }).click();
    await expect(page.getByText(/1,5 jam belum ditagih, senilai Rp\s?300\.000/)).toBeVisible();
    await page.getByRole("button", { name: "Tagih jam kerja" }).click();
    await expect(page.getByText(/^0 jam belum ditagih/)).toBeVisible();

    await page.getByLabel("Hasil diskusi atau keputusan").fill("Klien setuju warna biru");
    await page.getByRole("button", { name: "Simpan catatan" }).click();
    await expect(page.getByText("Klien setuju warna biru")).toBeVisible();

    const invoices = await prisma.invoice.findMany({ where: { client: { name } }, orderBy: { total: "desc" } });
    expect(invoices.map(({ status, total }) => [status, total])).toEqual([["DRAFT", 1_500_000], ["DRAFT", 300_000]]);
  } finally {
    await removeClients((await prisma.client.findMany({ where: { name }, select: { id: true } })).map(({ id }) => id));
  }
});

test("a proposal can be written, shared, and approved by the client", async ({ browser, baseURL, page }) => {
  const tag = crypto.randomUUID().slice(0, 8);
  const title = `Proposal ${tag}`;
  const client = await prisma.client.create({ data: { name: `Calon ${tag}`, phone: "081234567890" } });
  try {
    await page.goto(`/proposals/new?clientId=${client.id}`);
    await page.getByLabel("Judul proposal").fill(title);
    await page.getByLabel("Pekerjaan").first().fill("Situs profil");
    await page.getByLabel("Harga").first().fill("7500000");
    await page.getByRole("button", { name: "Simpan dan buat tautan" }).click();
    const dialog = page.getByRole("dialog", { name: "Bagikan proposal" });
    await expect(dialog).toBeVisible();
    const link = await dialog.getByLabel("Tautan untuk klien").inputValue();
    await expect(dialog.getByRole("link", { name: "Kirim lewat WhatsApp" })).toHaveAttribute("href", /wa\.me\/6281234567890/);

    const guest = await browser.newContext({ baseURL });
    const guestPage = await guest.newPage();
    await guestPage.goto(link);
    await expect(guestPage.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(guestPage.getByText(/7\.500\.000/).first()).toBeVisible();
    await guestPage.getByRole("button", { name: /setuju/i }).first().click();
    const confirm = guestPage.getByRole("dialog");
    if (await confirm.count()) await confirm.getByRole("button", { name: /setuju/i }).click();
    await expect.poll(async () => (await prisma.proposal.findFirstOrThrow({ where: { title } })).status).toBe("ACCEPTED");
    await guest.close();
  } finally {
    await prisma.proposal.deleteMany({ where: { title } });
    await removeClients([client.id]);
  }
});

test("settings save the business profile used on PDFs", async ({ page }) => {
  const key = "BUSINESS_PROFILE";
  const previous = await prisma.setting.findUnique({ where: { key } });
  try {
    await page.goto("/settings");
    await page.getByLabel("Nama usaha").fill("Usaha Uji");
    await page.getByRole("button", { name: "Tambah rekening" }).click();
    await page.getByRole("button", { name: "Simpan identitas usaha" }).click();
    await expect(page.getByLabel(/^Bank/).last()).toBeFocused();
    await page.getByRole("button", { name: "Hapus rekening 3" }).click();
    await page.getByRole("button", { name: "Simpan identitas usaha" }).click();
    await expect(page.getByText(/Identitas usaha tersimpan/)).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("Nama usaha")).toHaveValue("Usaha Uji");
  } finally {
    await prisma.setting.deleteMany({ where: { key } });
    if (previous) await prisma.setting.create({ data: { key, value: previous.value } });
  }
});

test("finance opens last month and a chosen range, and refuses a reversed one", async ({ page }) => {
  const now = wibDate();
  const [year, month] = now.split("-").map(Number);
  const lastMonth = new Date(Date.UTC(year, month - 2, 1)).toLocaleDateString("id-ID", { month: "long", year: "numeric", timeZone: "UTC" });

  await page.goto("/finance");
  await page.getByLabel("Periode").selectOption("last_month");
  await expect(page.getByRole("heading", { name: `Bersih, ${lastMonth}` })).toBeVisible();
  await expect(page.getByText(/^(Naik|Turun|Sama dengan) /)).toBeVisible();

  await page.getByLabel("Periode").selectOption("custom");
  await page.getByLabel("Dari tanggal").fill("2026-11-20");
  await page.getByLabel("Sampai tanggal").fill("2026-11-11");
  await page.getByRole("button", { name: "Tampilkan periode" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Tanggal akhir" })).toBeVisible();
  await page.getByLabel("Sampai tanggal").fill("2026-11-25");
  await page.getByRole("button", { name: "Tampilkan periode" }).click();
  await expect(page.getByRole("heading", { name: "Bersih, 20 sampai 25 Nov 2026" })).toBeVisible();

  await page.getByLabel("Mata uang").selectOption("USD");
  await expect(page).toHaveURL(/currency=USD.*from=2026-11-20.*to=2026-11-25/);
  await expect(page.getByLabel("Dari tanggal")).toHaveValue("2026-11-20");
});
