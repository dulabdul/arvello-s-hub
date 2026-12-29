import { expect, test } from "@playwright/test";
import { prisma } from "../../lib/db/prisma";
import { assertTestDatabase } from "../helpers/database";

const ROUTES = [
  "/",
  "/clients",
  "/projects",
  "/invoices",
  "/finance",
  "/proposals",
  "/domains",
  "/recurring",
  "/settings",
  "/portfolio",
];

const WIDTHS = [360, 390, 639, 640, 768, 1024, 1025, 1440];

test("all primary routes have zero horizontal overflow across mobile-to-desktop breakpoints, support dark mode, Escape closes modals, and logout clears private access", async ({
  page,
  context,
}) => {
  assertTestDatabase();
  await prisma.rateLimit.deleteMany();

  const loginRes = await context.request.post("/api/auth/login", {
    data: { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD },
  });
  expect(loginRes.status()).toBe(200);

  const manifest = await context.request.get("/manifest.webmanifest");
  expect(await manifest.json()).toMatchObject({ theme_color: "#0047AB", background_color: "#FFFFFF" });

  // Check overflow across key breakpoints & both themes
  for (const route of ROUTES) {
    await page.setViewportSize({ width: 360, height: 800 });
    const resp = await page.goto(route, { waitUntil: "domcontentloaded" });
    expect(resp?.status()).toBe(200);

    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 800 });
      const overflowLight = await page.evaluate(() => {
        document.documentElement.classList.remove("dark");
        return document.documentElement.scrollWidth - window.innerWidth;
      });
      expect(await page.evaluate(() => getComputedStyle(document.documentElement)
        .getPropertyValue("--color-primary").trim().toUpperCase())).toBe("#0047AB");
      expect(overflowLight, `Horizontal overflow on ${route} @ ${width}px (light)`).toBeLessThanOrEqual(1);

      const overflowDark = await page.evaluate(() => {
        document.documentElement.classList.add("dark");
        return document.documentElement.scrollWidth - window.innerWidth;
      });
      expect(await page.evaluate(() => getComputedStyle(document.documentElement)
        .getPropertyValue("--color-primary").trim().toUpperCase())).toBe("#60A5FA");
      expect(overflowDark, `Horizontal overflow on ${route} @ ${width}px (dark)`).toBeLessThanOrEqual(1);
    }
  }

  // Keyboard & modal Escape check on /clients
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/clients", { waitUntil: "domcontentloaded" });
  const addButton = page.getByRole("button", { name: /Klien Baru/i });
  await addButton.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // Logout & verify private data is not accessible when reopening dashboard
  const logoutRes = await context.request.post("/api/auth/logout");
  expect(logoutRes.status()).toBe(200);
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page).toHaveURL(/\/login/);

  await prisma.$disconnect();
});
