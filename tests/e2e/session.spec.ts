import { expect, test } from '@playwright/test';

test('guests are redirected from the dashboard to login', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL('/login');
  await expect(page.locator('input[type="password"]')).toBeVisible();
});

test('a link opened before login still leads there after login', async ({ page }) => {
  await page.goto('/invoices/missing/whatsapp');
  await expect(page).toHaveURL('/login?next=%2Finvoices%2Fmissing%2Fwhatsapp');
  await page.getByLabel('Email').fill(process.env.ADMIN_EMAIL!);
  await page.getByLabel('Kata sandi').fill(process.env.ADMIN_PASSWORD!);
  await page.getByRole('button', { name: 'Masuk' }).click();
  await expect(page).toHaveURL('/invoices');
});
