import { test, expect } from '@playwright/test';

test('the introduction video supports the range requests Safari needs', async ({ request }) => {
  const partial = await request.get('/introduction.mp4', { headers: { Range: 'bytes=0-1' } });
  expect(partial.status()).toBe(206);
  expect((await partial.body()).byteLength).toBe(2);
  const size = Number(partial.headers()['content-range']?.split('/')[1]);
  expect(size).toBeGreaterThan(1_000_000);
  const full = await request.get('/introduction.mp4');
  expect(full.status()).toBe(200);
  expect(full.headers()['content-type']).toBe('video/mp4');
  expect((await full.body()).byteLength).toBe(size);
  const outside = await request.get('/introduction.mp4', { headers: { Range: `bytes=${size}-` } });
  expect(outside.status()).toBe(416);
  expect(await (await request.get('/media/introduction.vtt')).text()).toContain('WEBVTT');
});

for (const width of [1280, 390]) {
  test(`the introduction loads and plays only after a click at ${width}px`, async ({ page }) => {
    const requests: string[] = [];
    page.on('request', (request) => requests.push(new URL(request.url()).pathname));
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await page.getByRole('link', { name: 'See it in motion' }).click();
    const play = page.getByRole('button', { name: 'Watch the introduction' });
    await expect(play).toBeInViewport();
    expect(requests).not.toContain('/introduction.mp4');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/introduction-video-${width}.png` });
    await play.click();
    await expect(play).toHaveCount(0);
    const video = page.locator('.video-frame video');
    await expect.poll(() => video.evaluate((element: HTMLVideoElement) => element.currentTime)).toBeGreaterThan(0);
    expect(await video.evaluate((element: HTMLVideoElement) => element.textTracks.length)).toBe(1);
  });
}
