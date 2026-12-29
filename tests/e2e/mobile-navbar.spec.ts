import { expect, test } from "@playwright/test";
import { encrypt, sessionCookie } from "../../lib/auth";

test.describe("Mobile iPhone PWA Navbar & Safe-Area Clearance", () => {
  test("all dashboard pages keep fixed opaque single-row navbar clear of Dynamic Island & blur", async ({
    baseURL,
    context,
    page,
  }) => {
    await context.addCookies([
      { url: baseURL!, name: sessionCookie, value: await encrypt({ user: { email: process.env.ADMIN_EMAIL! } }) },
    ]);

    const routes = ["/", "/clients", "/projects", "/invoices", "/finance", "/proposals", "/domains", "/recurring", "/settings"];

    for (const vp of [
      { width: 375, height: 667 },
      { width: 393, height: 852 },
      { width: 430, height: 932 },
    ]) {
      await page.setViewportSize(vp);
      for (const route of routes) {
        await page.goto(route);
        await expect(page.locator("header h1")).toBeVisible();
        await page.evaluate(() => {
          document.documentElement.style.setProperty("--pwa-safe-top", "73px");
        });
        await page.waitForTimeout(100);

        const audit = await page.evaluate(() => {
          const header = document.querySelector("header");
          const title = header?.querySelector("h1");
          if (!header || !title) return null;
          const hr = header.getBoundingClientRect();
          const titleRect = title.getBoundingClientRect();
          const hs = getComputedStyle(header);
          const hit = document.elementFromPoint(titleRect.left + 8, titleRect.top + titleRect.height / 2);
          const buttons = Array.from(header.querySelectorAll("button, a")).filter(
            (el) => getComputedStyle(el).display !== "none" && el.getBoundingClientRect().width > 0,
          );
          const actionRects = buttons.map((b) => {
            const r = b.getBoundingClientRect();
            return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height };
          });
          return {
            position: hs.position,
            headerTop: hr.top,
            headerHeight: hr.height,
            titleTop: titleRect.top,
            titleRight: titleRect.right,
            titleHeight: titleRect.height,
            titleHitVisible: Boolean(hit && (hit === title || title.contains(hit))),
            actionRects,
            horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth,
          };
        });

        expect(audit).not.toBeNull();
        expect(audit!.position).toBe("fixed");
        expect(audit!.headerTop).toBe(0);
        expect(audit!.titleTop).toBeGreaterThanOrEqual(73);
        expect(audit!.titleHeight).toBeLessThanOrEqual(32);
        expect(audit!.titleHitVisible).toBe(true);
        expect(audit!.horizontalOverflow).toBe(false);
        for (const ar of audit!.actionRects) {
          expect(ar.top).toBeGreaterThanOrEqual(73);
          expect(ar.bottom).toBeLessThanOrEqual(audit!.headerHeight + 1);
          expect(ar.left).toBeGreaterThanOrEqual(audit!.titleRight - 1);
        }

        await page.evaluate(() => window.scrollTo(0, 400));
        await page.waitForTimeout(50);
        const scrollAudit = await page.evaluate(() => ({
          headerTop: document.querySelector("header")?.getBoundingClientRect().top,
          titleTop: document.querySelector("header h1")?.getBoundingClientRect().top,
        }));
        expect(scrollAudit.headerTop).toBe(0);
        expect(scrollAudit.titleTop).toBeGreaterThanOrEqual(73);
      }
    }
  });
});
