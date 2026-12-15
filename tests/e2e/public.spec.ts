import { expect, test } from "@playwright/test";
import { prisma } from "../../lib/db/prisma";
import { assertTestDatabase } from "../helpers/database";

test("guest and administrator route access", async ({ page, context }) => {
  assertTestDatabase();
  const request = context.request;
  const proposal = await prisma.proposal.create({
    data: {
      title: "Guest access fixture", content: [], status: "SENT",
      prospectName: "Example", sentAt: new Date(), expiresAt: new Date(Date.now() + 86400000),
    },
  });
  const path = `/proposal/${proposal.token}`;
  const api = `/api/public${path}`;
  try {
    for (const asset of ["/manifest.webmanifest", "/sw.js", "/logo.png", "/icons/icon-192x192.png"]) {
      expect((await request.get(asset, { maxRedirects: 0 })).status()).toBe(200);
    }
    for (const privateApi of ["/api/clients", "/api/proposals/public", "/api/projects/image.png"]) {
      const denied = await request.get(privateApi, { maxRedirects: 0 });
      expect(denied.status()).toBe(401);
      expect(denied.headers()["content-type"]).toContain("application/json");
    }
    expect((await request.get("/api/cron/domain-reminders")).status()).toBe(405);
    expect((await request.post("/api/cron/domain-reminders")).status()).toBe(401);
    for (const signedIn of [false, true]) {
      expect((await page.goto("/portfolio"))?.status()).toBe(200);
      await expect(page).toHaveURL("/portfolio");
      expect((await page.reload())?.status()).toBe(200);
      await page.goto(path);
      await expect(page.getByRole("heading", { name: proposal.title })).toBeVisible();
      await page.reload();
      await expect(page.getByRole("heading", { name: proposal.title })).toBeVisible();
      expect((await request.get(api, { maxRedirects: 0 })).status()).toBe(200);
      await page.goto("/");
      await expect(page).toHaveURL(signedIn ? "/" : "/login");
      if (!signedIn) {
        expect((await request.post(api, { data: { action: "REJECT" } })).status()).toBe(200);
        const login = await request.post("/api/auth/login", {
          data: { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD },
        });
        expect(login.status()).toBe(200);
      }
    }
    expect((await request.get("/api/clients")).status()).toBe(200);
    expect((await request.post("/api/auth/logout")).status()).toBe(200);
    expect((await request.get("/api/clients")).status()).toBe(401);
  } finally {
    await prisma.proposal.delete({ where: { id: proposal.id } });
    await prisma.$disconnect();
  }
});
