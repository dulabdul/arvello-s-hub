import { expect, test } from '@playwright/test';

test('guests are redirected from the dashboard to login', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL('/login');
  await expect(page.locator('input[type="password"]')).toBeVisible();
});
