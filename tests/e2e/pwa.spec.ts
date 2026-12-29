import { expect, test } from "@playwright/test";
import { encrypt, sessionCookie } from "../../lib/auth";

test.use({serviceWorkers:"allow"});
test("new service worker removes old private caches and never stores dashboard HTML",async ({baseURL,context,page})=>{
  await context.addCookies([{url:baseURL!,name:sessionCookie,value:await encrypt({user:{email:process.env.ADMIN_EMAIL!}})}]);
  await page.goto("/manifest.webmanifest");
  await page.evaluate(async()=>{
    const old=await caches.open("arvello-hub-v2");
    const stale = await caches.open("arvello-hub-v3");
    await stale.put("/_next/static/legacy.css", new Response("header {left:0}"));
    await old.put("/",new Response("private data"));
  });
  await page.goto("/");
  await page.evaluate(async()=>{await navigator.serviceWorker.ready;});
  await page.reload();
  await expect(page.getByRole("heading",{level:1,name:"Hari ini"})).toBeVisible();
  expect((await context.request.post("/api/auth/logout")).ok()).toBeTruthy();
  await page.reload();
  await expect(page).toHaveURL("/login");
  const found=await page.evaluate(async()=>{
    const names=await caches.keys();
    return {
      old:names.includes("arvello-hub-v2"),
      stale:names.includes("arvello-hub-v3"),
      bundles:(await Promise.all(names.map(async name => (await (await caches.open(name)).keys())
        .some(request => new URL(request.url).pathname.startsWith("/_next/static/"))))).some(Boolean),
      dashboard:!!(await caches.match("/")),
      api:!!(await caches.match("/api/dashboard")),
    };
  });
  expect(found).toEqual({old:false,stale:false,bundles:false,dashboard:false,api:false});
});

test("sidebar leaves the heading visible after collapse and expansion", async ({baseURL,context,page}) => {
  await context.addCookies([{url:baseURL!,name:sessionCookie,value:await encrypt({user:{email:process.env.ADMIN_EMAIL!}})}]);
  for (const path of ["/","/clients"]) {
    await page.goto(path);
    const toggle = page.locator("aside button[aria-controls='sidebar-links']");
    for (const width of [768,1024,1440]) {
      await page.setViewportSize({width,height:800});
      for (const expanded of [false,true]) {
        await toggle.click();
        await expect(toggle).toHaveAttribute("aria-expanded",String(expanded));
        await expect(page.locator("aside a svg").first()).toHaveCSS("width","44px");
        const visible = await page.locator("main header h1").evaluate(heading => {
          const rect = heading.getBoundingClientRect();
          const edge = document.querySelector("aside")!.getBoundingClientRect().right;
          return rect.left >= edge + 16 && heading.scrollWidth <= heading.clientWidth + 1 &&
            heading.contains(document.elementFromPoint(rect.left + 4, rect.top + rect.height / 2));
        });
        expect(visible).toBe(true);
      }
    }
  }
});

test("mobile PWA keeps sticky header visible on scroll and clears safe-area for notifications", async ({ baseURL, context, page }) => {
  await context.addCookies([{ url: baseURL!, name: sessionCookie, value: await encrypt({ user: { email: process.env.ADMIN_EMAIL! } }) }]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/invoices");
  await expect(page.locator(".z-\\[99999\\]")).toHaveCount(0);
  await page.evaluate(() => window.scrollTo(0, 400));

  const headerState = await page.locator("main header").evaluate((header) => {
    const rect = header.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + 24, rect.top + 24);
    return {
      top: rect.top,
      height: rect.height,
      notCovered: Boolean(hit && header.contains(hit)),
    };
  });
  expect(headerState.top).toBeGreaterThanOrEqual(0);
  expect(headerState.top).toBeLessThanOrEqual(2);
  expect(headerState.notCovered).toBe(true);

  const navBox = await page.locator("nav").last().boundingBox();
  expect(navBox).not.toBeNull();
  expect(navBox!.y + navBox!.height).toBeLessThanOrEqual(845);
});
