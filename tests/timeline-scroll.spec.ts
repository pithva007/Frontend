import { expect, test } from '@playwright/test';

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    test(`timeline unfolds and restacks when scrolling back at ${viewport.width}px`, async ({ page }) => {
        await page.setViewportSize(viewport);
        await page.goto('/');
        const timeline = page.getByRole('region', { name: 'Event Timeline' });
        await expect(timeline.getByRole('listitem')).toHaveCount(5);
        await page.evaluate(() => document.fonts.ready);
        const covers = timeline.locator('[data-timeline-cover]');
        const cards = timeline.locator('[data-timeline-card]');
        await expect(covers.first()).toHaveCSS('opacity', '1');

        const desktop = viewport.width > 768;
        const start = await timeline.evaluate(section => {
            const rect = section.getBoundingClientRect();
            return innerWidth > 768
                ? innerHeight + rect.left
                : rect.top + innerHeight * (1.5 - 0.38);
        });
        const scroll = (top: number) => page.evaluate(y => window.scrollTo({ top: y, behavior: 'instant' }), top);
        const opacity = () => covers.evaluateAll(nodes => nodes.map(node => getComputedStyle(node).opacity));

        const travel = viewport.height * (desktop ? 2.2 : 0.56);
        await scroll(start + travel * (desktop ? 0.67 : 0.56));
        const spark = timeline.locator('[data-timeline-spark]');
        await expect(spark).toHaveCSS('opacity', '1');
        await expect(cards.first()).toHaveCSS('opacity', '1');
        await expect.poll(async () => Number((await opacity()).at(-1))).toBeGreaterThan(0);

        await scroll(start + travel);
        await expect.poll(opacity).toEqual(['0', '0', '0', '0', '0']);
        const positions = await cards.evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect()));
        for (let i = 1; i < positions.length; i++) {
            const previous = positions[i - 1];
            expect(desktop ? positions[i].left - previous.right : positions[i].top - previous.bottom).toBeGreaterThan(0);
        }

        await scroll(start);
        await expect.poll(opacity, { timeout: 750 }).toEqual(['1', '1', '1', '1', '1']);
        const stack = await covers.evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect()));
        expect(stack.every(rect => rect.left < stack[0].right && rect.top < stack[0].bottom)).toBeTruthy();
    });
}

test('reduced motion shows the complete schedule immediately', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    const timeline = page.getByRole('region', { name: 'Event Timeline' });
    await expect(timeline.locator('[data-timeline-card] time')).toHaveText([
        'December 28, 2026', 'January 27, 2027', 'January 28, 2027', 'January 29, 2027', 'January 30, 2027',
    ]);
    await expect(timeline.locator('[data-timeline-cover]').first()).toHaveCSS('opacity', '0');
});

test('resizing the desktop preview keeps the deck centered on entry', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/');
    const timeline = page.getByRole('region', { name: 'Event Timeline' });
    const covers = timeline.locator('[data-timeline-cover]');
    await expect(covers.first()).toHaveCSS('opacity', '1');
    await page.evaluate(() => window.scrollTo({ top: innerHeight + 3 * innerWidth + 100, behavior: 'instant' }));
    await expect.poll(async () => Math.abs((await timeline.boundingBox())!.x)).toBeLessThan(2);
    await page.setViewportSize({ width: 874, height: 730 });
    await expect.poll(async () => (await timeline.boundingBox())!.width).toBe(874);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));

    await expect.poll(async () => Math.abs((await timeline.boundingBox())!.x)).toBeLessThan(2);
    await expect(covers.first()).toHaveCSS('opacity', '1');
    await expect(covers.last()).toHaveCSS('opacity', '1');
});
