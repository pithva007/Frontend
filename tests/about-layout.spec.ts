import { expect, test } from '@playwright/test';

for (const [width, height] of [[769, 800], [874, 730], [844, 390], [1280, 500], [390, 844], [1440, 900], [1024, 768], [320, 740]]) {
    test(`About text remains visible at ${width} × ${height}`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await page.goto('/');
        await page.getByText('Initializing...').waitFor({ state: 'hidden' });
        await page.evaluate(() => document.fonts.ready);
        await page.evaluate(() => {
            const text = document.querySelector('[class*=AboutSection][class*=textBox]')!;
            const box = text.getBoundingClientRect();
            window.scrollTo({
                top: innerWidth > 768
                    ? innerHeight + box.x + box.width / 2 - innerWidth / 2
                    : innerHeight * 1.5 + box.y - 120,
                behavior: 'instant',
            });
        });
        await expect.poll(async () => page.evaluate(() => {
            const text = document.querySelector('[class*=AboutSection][class*=textBox]')!;
            const image = document.querySelector('[class*=aboutImage]')!;
            const copy = Array.from(text.querySelectorAll('p')).map(p => p.getBoundingClientRect());
            const art = image.getBoundingClientRect();
            const nav = document.querySelector('header')!.getBoundingClientRect();
            // The SVGs include transparent margins around their visible panels.
            const banners = Array.from(document.querySelectorAll('[class*=hours], [class*=universities]'));
            const clearsBanners = innerWidth <= 768 || (
                banners.length === 2 && banners.every(banner => {
                    const bounds = banner.getBoundingClientRect();
                    return art.left + art.width * 0.8 < bounds.left + bounds.width * 0.16;
                })
            );
            return clearsBanners && copy.every(rect =>
                rect.left >= 0 && rect.right <= innerWidth + 1 &&
                rect.top >= nav.bottom - 1 && rect.bottom <= innerHeight &&
                rect.left >= art.left + art.width * 0.24 &&
                rect.right <= art.right - art.width * 0.24 &&
                rect.top >= art.top + art.height * 0.10 &&
                rect.bottom <= art.top + art.height * 0.39
            );
        }), { timeout: 10_000 }).toBe(true);
    });
}
