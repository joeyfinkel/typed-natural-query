import { test, expect } from '@playwright/test';

test('server renders the marketing page and docs with SEO metadata', async ({ request }) => {
  const home = await request.get('/');
  const homeHtml = await home.text();
  expect(home.status()).toBe(200);
  expect(homeHtml).toContain('Queries that read');
  expect(homeHtml).toContain('property="og:description"');
  const docs = await request.get('/docs/v0/type-safety');
  const docsHtml = await docs.text();
  expect(docs.status()).toBe(200);
  expect(docsHtml).toContain('See the type safety');
  expect(docsHtml).toContain('twoslash-hover');
  expect(docsHtml).toContain('twoslash-popup-container');
  expect(docsHtml).toContain('name="description"');
  expect((await request.get('/sitemap.xml')).status()).toBe(200);
  expect(await (await request.get('/sitemap.xml')).text()).toContain('/docs/v0/type-safety');
  expect(await (await request.get('/robots.txt')).text()).toContain('Sitemap:');
  expect((await request.get('/docs/v0/missing-page')).status()).toBe(404);
});

test('marketing demo, Spacious navigation, hover types and search work after hydration', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  expect(errors).toEqual([]);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Queries that read');
  await page.getByRole('button', { name: 'Show this step' }).last().click();
  await expect(page.locator('.collection-heading')).toContainText('1 / 4 matching');
  await page.evaluate(() => Reflect.set(window, '__navigationMarker', 'client-navigation'));
  await page.getByRole('link', { name: 'Start building' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your first query');
  await expect(page.locator('#nd-page-panel')).toBeVisible();
  expect(await page.evaluate(() => Reflect.get(window, '__navigationMarker'))).toBe('client-navigation');
  await page.locator('#main-content').getByRole('link', { name: 'inspect the type safety' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('See the type safety');
  const hover = page.locator('.twoslash-hover').filter({ hasText: 'matches' }).first();
  await hover.hover();
  const popup = hover.locator('.twoslash-popup-container');
  await expect(popup).toHaveCSS('opacity', '1');
  await expect(popup).toContainText('Product[]');
  await page.keyboard.press('Control+k');
  await page.getByPlaceholder('Search documentation…').fill('getters');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByPlaceholder('Search documentation…').fill('Name predicates');
  await page.getByRole('dialog').getByText('Name predicates and pass values').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Name predicates and pass values');
  expect(errors).toEqual([]);
});

test('Spacious navigation works on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/docs/v0/getting-started');
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your first query');
  await page.getByRole('button', { name: 'Open Sidebar', exact: true }).click();
  await page.getByRole('complementary').getByRole('link', { name: 'See the type safety', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('See the type safety');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
