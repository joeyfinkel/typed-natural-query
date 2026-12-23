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
  await expect(page.locator('.collection-heading')).toContainText('2 / 4 matching');
  await page.evaluate(() => Reflect.set(window, '__navigationMarker', 'client-navigation'));
  await page.getByRole('link', { name: 'Start building' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your first query');
  await expect(page.locator('#nd-page-panel')).toBeVisible();
  expect(await page.evaluate(() => Reflect.get(window, '__navigationMarker'))).toBe('client-navigation');
  await page.locator('#main-content').getByRole('link', { name: 'inspect the type safety' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('See the type safety');
  const hover = page.locator('.twoslash-hover').filter({ hasText: /rows$/ }).first();
  await hover.hover();
  const popup = page.getByRole('tooltip');
  await expect(popup).toBeVisible();
  await expect(popup).toContainText('category: "audio"');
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
  await page.getByRole('button', { name: 'Open navigation', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Navigation', exact: true })
    .getByRole('link', { name: 'See the type safety', exact: true })
    .click();
  await expect(page.getByRole('dialog', { name: 'Navigation', exact: true })).not.toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('See the type safety');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('docs share the site identity and code blocks keep types readable', async ({ page }) => {
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  const headerColor = await page.locator('.site-header').evaluate((element) => getComputedStyle(element).backgroundColor);
  const headerFont = await page.locator('.site-brand').evaluate((element) => getComputedStyle(element).fontFamily);
  await page.goto('/docs/v0/type-safety');
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
  expect(await page.locator('.site-header').evaluate((element) => getComputedStyle(element).backgroundColor)).toBe(headerColor);
  expect(await page.locator('.site-brand').evaluate((element) => getComputedStyle(element).fontFamily)).toBe(headerFont);
  expect(await page.locator('#fd-spacious-layout').evaluate((element) => getComputedStyle(element).backgroundColor)).toBe(
    'rgb(16, 23, 17)',
  );
  await expect(page.locator('.code-block .twoslash-popup-container:visible')).toHaveCount(0);
  expect(
    await page
      .locator('.code-block .line')
      .first()
      .evaluate((element) => getComputedStyle(element).backgroundColor),
  ).toBe('rgba(0, 0, 0, 0)');
  const token = page.locator('.twoslash-hover').filter({ hasText: /rows$/ }).first();
  await token.focus();
  await expect(page.getByRole('tooltip')).toContainText('category: "audio"');
  const bounds = await page.getByRole('tooltip').boundingBox();
  expect(bounds?.width).toBeGreaterThan(300);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  await page.locator('.code-block').first().locator('.twoslash-hover').filter({ hasText: 'createQuery' }).first().focus();
  await expect(page.getByRole('tooltip')).toContainText('createQuery');
  const signatureBounds = await page.getByRole('tooltip').boundingBox();
  expect((signatureBounds?.y ?? 0) + (signatureBounds?.height ?? 0)).toBeLessThanOrEqual(720);
  expect(await page.getByRole('tooltip').evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
  await page.keyboard.press('Escape');
  await page.evaluate(() =>
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (text: string) => Reflect.set(window, '__copiedCode', text) },
    }),
  );
  await page.getByRole('button', { name: 'Copy code', exact: true }).first().click();
  await expect(page.getByRole('status')).toHaveText('Code copied to clipboard.');
  const copied = await page.evaluate(() => Reflect.get(window, '__copiedCode'));
  expect(copied).toContain('const rows');
  expect(copied).not.toContain('TYPE INFORMATION');
  expect(copied).not.toContain('^?');
  await page.screenshot({ path: 'test-results/docs-consistency.png', fullPage: false });
});

test('type tooltips fit the mobile viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/docs/v0/type-safety');
  await page.waitForLoadState('networkidle');
  const token = page.locator('.twoslash-hover').filter({ hasText: /rows$/ }).first();
  await token.scrollIntoViewIfNeeded();
  await token.focus();
  await expect(page.getByRole('tooltip')).toContainText('category: "audio"');
  const bounds = await page.getByRole('tooltip').boundingBox();
  expect(bounds?.x).toBeGreaterThanOrEqual(0);
  expect((bounds?.x ?? 0) + (bounds?.width ?? 0)).toBeLessThanOrEqual(390);
  expect((bounds?.y ?? 0) + (bounds?.height ?? 0)).toBeLessThanOrEqual(844);
  await page.screenshot({ path: 'test-results/docs-mobile-tooltip.png', fullPage: false });
});

test('mobile demo preserves a chosen step while scrolling to the result', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Go to step 1' }).click();
  await page.locator('.collection-heading').scrollIntoViewIfNeeded();
  await expect(page.locator('.collection-heading')).toContainText('4 / 4 matching');
  await expect(page.locator('.demo-code')).toContainText("query('all')");
});

test('one mobile drawer navigates between the homepage and documentation', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  const trigger = page.getByRole('button', { name: 'Open navigation', exact: true });
  await trigger.click();
  const drawer = page.getByRole('dialog', { name: 'Navigation', exact: true });
  await expect(drawer).toBeVisible();
  await expect(drawer.getByRole('link', { name: 'Home', exact: true })).toHaveClass(/active/);
  await expect(drawer.getByRole('link', { name: 'The idea', exact: true })).not.toHaveClass(/active/);
  await expect(drawer.getByRole('button', { name: 'Close navigation' })).toBeFocused();
  await page.screenshot({ path: 'test-results/mobile-global-navigation.png', fullPage: false });
  await drawer.getByRole('link', { name: 'Your first query', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your first query');
  await expect(drawer).not.toBeVisible();
  await trigger.click();
  await page.keyboard.press('Escape');
  await expect(drawer).not.toBeVisible();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await page.setViewportSize({ width: 1024, height: 844 });
  await expect(drawer).not.toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await trigger.click();
  await drawer.getByRole('link', { name: 'Home', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Queries that read');
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).not.toBeVisible();
});

test('mobile scrolling builds the query with the result kept on screen', async ({ page }) => {
  const steps = [
    { progress: 0.1, matching: 4 },
    { progress: 0.3, matching: 3 },
    { progress: 0.5, matching: 2 },
    { progress: 0.7, matching: 2 },
    { progress: 0.9, matching: 2 },
  ];

  for (const height of [844, 667]) {
    await page.setViewportSize({ width: 390, height });
    await page.goto('/');
    await page.waitForLoadState('networkidle');

    for (const [index, { progress, matching }] of steps.entries()) {
      await page.locator('.query-story').evaluate((element, progress) => {
        const header = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--site-header-height'));
        const start = window.scrollY + element.getBoundingClientRect().top - header;
        const distance = element.getBoundingClientRect().height - window.innerHeight + header;
        window.scrollTo({ top: start + distance * progress, behavior: 'instant' });
      }, progress);
      await expect(page.locator('.mobile-story-progress .step-number')).toContainText(`0${index + 1} / 05`);
      await expect(page.locator('.collection-heading')).toContainText(`${matching} / 4 matching`);
      const result = await page.locator('.result-line').boundingBox();
      expect(result?.y).toBeGreaterThan(64);
      expect((result?.y ?? 0) + (result?.height ?? 0)).toBeLessThanOrEqual(height);
    }
  }

  await page.screenshot({ path: 'test-results/mobile-scroll-demo.png', fullPage: false });
});
