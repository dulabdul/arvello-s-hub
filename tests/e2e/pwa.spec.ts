import { expect, test } from "@playwright/test";
import { encrypt, sessionCookie } from "../../lib/auth";

test.use({serviceWorkers:"allow"});
test("new service worker removes old private caches and never stores dashboard HTML",async ({baseURL,context,page})=>{
  await context.addCookies([{url:baseURL!,name:sessionCookie,value:await encrypt({user:{email:process.env.ADMIN_EMAIL!}})}]);
  await page.goto("/manifest.webmanifest");
  await page.evaluate(async()=>{
    const old=await caches.open("arvello-hub-v2");
    await old.put("/",new Response("private data"));
  });
  await page.goto("/");
  await page.evaluate(async()=>{await navigator.serviceWorker.ready;});
  await page.reload();
  await expect(page.getByText("Dashboard Utama",{exact:true})).toBeVisible();
  expect((await context.request.post("/api/auth/logout")).ok()).toBeTruthy();
  await page.reload();
  await expect(page).toHaveURL("/login");
  const found=await page.evaluate(async()=>{
    const names=await caches.keys();
    return {
      old:names.includes("arvello-hub-v2"),
      dashboard:!!(await caches.match("/")),
      api:!!(await caches.match("/api/dashboard")),
    };
  });
  expect(found).toEqual({old:false,dashboard:false,api:false});
});
