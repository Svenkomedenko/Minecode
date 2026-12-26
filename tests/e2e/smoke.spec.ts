import { expect, test } from '@playwright/test';

test('stranica se učita bez grešaka u konzoli', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./');
  await expect(page.locator('html[data-ready="1"]')).toBeAttached();
  expect(errors).toEqual([]);
});
