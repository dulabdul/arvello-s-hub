import { expect, test, type Page } from "@playwright/test";
import { prisma } from "../../lib/db/prisma";
import { encrypt, sessionCookie } from "../../lib/auth";
import { assertTestDatabase, removeClients } from "../helpers/database";

const LONG = "PT Perusahaan Dengan Nama Sangat Panjang Sekali Nusantara";
const WIDTHS = [360, 390, 640, 768, 820, 1024, 1180, 1280, 1440, 1920];
let ids: { client: string; project: string; domain: string; expense: string; transaction: string };

test.beforeAll(async () => {
  assertTestDatabase();
  const tag = crypto.randomUUID().slice(0, 8);
  const client = await prisma.client.create({
    data: { name: `${LONG} ${tag}`, company: LONG, email: `alamat-surel-yang-cukup-panjang-${tag}@perusahaan-contoh.test`, phone: "0812-3456-7890", leadSource: "Rekomendasi klien lama" },
  });
  const project = await prisma.project.create({
    data: { clientId: client.id, name: `Pengembangan sistem informasi terpadu ${tag}`, value: 1_250_000_000, status: "IN_PROGRESS", contractType: "HOURLY", hourlyRate: 350_000, deadline: new Date("2026-12-01") },
  });
  await prisma.task.create({ data: { projectId: project.id, title: LONG, milestone: true, done: true, amount: 625_000_000, dueDate: new Date("2026-12-20") } });
  await prisma.timeEntry.create({ data: { projectId: project.id, date: new Date("2026-12-20"), minutes: 90, note: LONG } });
  await prisma.invoice.create({
    data: { clientId: client.id, projectId: project.id, number: `INV-LAYOUT-${tag}`, items: [], subtotal: 1_250_000_000, total: 1_250_000_000, status: "UNPAID", dueDate: new Date("2026-12-01") },
  });
  await prisma.proposal.create({ data: { clientId: client.id, title: `${LONG} ${tag}`, content: [], total: 1_250_000_000, status: "SENT", sentAt: new Date() } });
  const domain = await prisma.domain.create({
    data: { name: `nama-domain-yang-panjang-sekali-${tag}.example.test`, status: "ACTIVE", registrar: "RumahWeb", projectId: project.id, expiresAt: new Date("2027-01-05") },
  });
  const expense = await prisma.recurringItem.create({
    data: { type: "EXPENSE", title: `${LONG} ${tag}`, amount: 1_250_000, nextDate: new Date("2027-01-05"), dayOfMonth: 5 },
  });
  const transaction = await prisma.transaction.create({
    data: { type: "EXPENSE", amount: 1_250_000_000, category: "Perangkat Lunak dan Lisensi", description: LONG, date: new Date() },
  });
  ids = { client: client.id, project: project.id, domain: domain.id, expense: expense.id, transaction: transaction.id };
});

test.afterAll(async () => {
  await prisma.transaction.delete({ where: { id: ids.transaction } });
  await prisma.recurringItem.delete({ where: { id: ids.expense } });
  await prisma.domain.delete({ where: { id: ids.domain } });
  await removeClients([ids.client]);
  await prisma.$disconnect();
});

test.beforeEach(async ({ baseURL, context }) => {
  await context.addCookies([
    { url: baseURL!, name: sessionCookie, value: await encrypt({ user: { email: process.env.ADMIN_EMAIL! } }) },
  ]);
});

/** Elements that scroll sideways, or that stick out of the main area. */
const sidewaysOffenders = (page: Page) =>
  page.evaluate(() => {
    const main = document.querySelector("main")!;
    const edge = main.getBoundingClientRect();
    return Array.from(main.querySelectorAll<HTMLElement>("*"))
      .filter((element) => {
        const style = getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        if (rect.width <= 1 || rect.height <= 1 || element.closest(".sr-only, svg")) return false;
        const scrolls = ["auto", "scroll"].includes(style.overflowX) && element.scrollWidth > element.clientWidth + 1;
        return scrolls || rect.right > edge.right + 1 || rect.left < edge.left - 1;
      })
      .slice(0, 3)
      .map((element) => `${element.tagName}.${element.className.toString().slice(0, 80)}`);
  });

const PAGES: { name: string; path: () => string; ready: string; prepare?: (page: Page) => Promise<void> }[] = [
  { name: "hari ini", path: () => "/", ready: LONG },
  { name: "klien", path: () => "/clients", ready: LONG },
  { name: "detail klien", path: () => `/clients/${ids.client}`, ready: LONG },
  { name: "papan proyek", path: () => "/projects", ready: LONG },
  {
    name: "tabel proyek",
    path: () => "/projects",
    ready: LONG,
    prepare: async (page) => page.getByText("Tabel", { exact: true }).click(),
  },
  { name: "detail proyek", path: () => `/projects/${ids.project}`, ready: LONG },
  { name: "invoice", path: () => "/invoices", ready: LONG },
  { name: "proposal", path: () => "/proposals", ready: LONG },
  { name: "keuangan", path: () => "/finance", ready: LONG },
  { name: "tagihan rutin", path: () => "/recurring", ready: LONG },
  { name: "domain", path: () => "/domains", ready: "nama-domain-yang-panjang" },
  { name: "pengaturan", path: () => "/settings", ready: "Rekening untuk pembayaran" },
];

for (const { name, path, ready, prepare } of PAGES) {
  test(`${name}: nothing scrolls sideways with the sidebar open or collapsed`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(path());
    await expect(page.getByText(ready).first()).toBeAttached();
    await prepare?.(page);
    const toggle = page.locator("aside button[aria-controls='sidebar-links']");
    for (const collapsed of [false, true]) {
      if (collapsed) await toggle.click();
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        await page.waitForTimeout(250);
        expect(await sidewaysOffenders(page), `${name} at ${width}px, collapsed=${collapsed}`).toEqual([]);
        if (!name.startsWith("detail")) {
          const cut = await page.locator("main header h1").evaluate((title) => title.scrollWidth > title.clientWidth);
          expect(cut, `${name} title is cut at ${width}px`).toBe(false);
        }
      }
      await page.setViewportSize({ width: 1440, height: 900 });
    }
  });
}

test("every dropdown uses the app's own chevron and keeps its text clear of it", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const check = async (where: string, minimum: number) => {
    const selects = await page.locator("select").evaluateAll((elements) =>
      elements.map((element) => {
        const style = getComputedStyle(element);
        const icon = element.parentElement?.querySelector("svg");
        const gap = icon ? icon.getBoundingClientRect().left - (element.getBoundingClientRect().right - parseFloat(style.paddingRight)) : -1;
        return { appearance: style.appearance, gap, cursor: style.cursor, expected: element.matches(":disabled") ? "not-allowed" : "pointer" };
      }),
    );
    expect(selects.length, where).toBeGreaterThanOrEqual(minimum);
    for (const select of selects) {
      expect(select.appearance, where).toBe("none");
      expect(select.gap, where).toBeGreaterThanOrEqual(0);
      expect(select.cursor, where).toBe(select.expected);
    }
  };
  for (const [path, minimum] of [["/domains", 3], ["/projects", 1], [`/projects/${ids.project}`, 1], ["/finance", 1]] as const) {
    await page.goto(path);
    await expect(page.locator("select").first()).toBeVisible();
    await check(path, minimum);
  }
  for (const path of ["/projects?action=new", "/invoices?action=new"]) {
    await page.goto(path);
    await expect(page.getByRole("dialog").locator("select").first()).toBeVisible();
    await check(path, 2);
  }
});
