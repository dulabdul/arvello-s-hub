import { expect, test } from "@playwright/test";
import { encrypt, sessionCookie } from "../../lib/auth";

test.describe("Modal keyboard focus & stacked modal isolation", () => {
  test("typing character-by-character keeps input focus inside every modal", async ({ baseURL, context, page }) => {
    await context.addCookies([
      { url: baseURL!, name: sessionCookie, value: await encrypt({ user: { email: process.env.ADMIN_EMAIL! } }) },
    ]);
    await page.setViewportSize({ width: 393, height: 852 });

    // 1. TransactionModal via MobileNav '+' button + nested CategoryManagerModal Escape behavior
    await page.goto("/");
    const mobileNav = page.locator("nav").last();
    await mobileNav.locator('[aria-label="Catat Transaksi Cepat"]').click();
    const txDialog = page.getByRole("dialog").first();
    await expect(txDialog).toBeVisible();

    const nominalInput = txDialog.locator('input[inputmode="numeric"]').first();
    await nominalInput.click();
    await nominalInput.fill("");
    for (const ch of "125000") {
      await page.keyboard.type(ch, { delay: 15 });
      const stillFocused = await nominalInput.evaluate((el) => document.activeElement === el);
      expect(stillFocused).toBe(true);
    }
    await expect(nominalInput).toHaveValue("125.000");

    const descInput = txDialog.getByPlaceholder("Catatan tambahan");
    await descInput.click();
    for (const ch of "Biaya Server") {
      await page.keyboard.type(ch, { delay: 10 });
      const stillFocused = await descInput.evaluate((el) => document.activeElement === el);
      expect(stillFocused).toBe(true);
    }
    await expect(descInput).toHaveValue("Biaya Server");

    // Open stacked CategoryManagerModal -> Escape should ONLY close top modal
    await txDialog.getByRole("button", { name: "Kelola Kategori" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(2);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // 2. Clients modal typing stability
    await page.goto("/clients");
    await page.locator("header button", { hasText: /Baru|Klien Baru/i }).click();
    const clientDialog = page.getByRole("dialog");
    await expect(clientDialog).toBeVisible();
    const clientNameInput = clientDialog.locator("input").first();
    await clientNameInput.click();
    for (const ch of "PT Arvello") {
      await page.keyboard.type(ch, { delay: 10 });
      const stillFocused = await clientNameInput.evaluate((el) => document.activeElement === el);
      expect(stillFocused).toBe(true);
    }
    await expect(clientNameInput).toHaveValue("PT Arvello");
    await page.keyboard.press("Escape");

    // 3. Invoices Create modal typing stability
    await page.goto("/invoices");
    await page.locator("header button", { hasText: /Buat/i }).click();
    const createInvDialog = page.getByRole("dialog");
    await expect(createInvDialog).toBeVisible();
    const itemDesc = createInvDialog.getByPlaceholder(/Deskripsi item/i).first();
    await itemDesc.click();
    await itemDesc.fill("");
    for (const ch of "Desain UI") {
      await page.keyboard.type(ch, { delay: 10 });
      const stillFocused = await itemDesc.evaluate((el) => document.activeElement === el);
      expect(stillFocused).toBe(true);
    }
    await expect(itemDesc).toHaveValue("Desain UI");
  });
});
