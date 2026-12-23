import { expect, test, type Page } from '@playwright/test';

const TOKEN_KEY = 'hackamined_2_0_token';

const VIEWPORTS: ReadonlyArray<[number, number]> = [
    [320, 568],
    [390, 844],
    [768, 1024],
    [1024, 768],
    [1366, 768],
    [1920, 1080],
];

async function seedAdminToken(page: Page, token = 'synthetic-admin-token') {
    await page.goto('/contact');
    await page.evaluate(
        ({ key, value }) => localStorage.setItem(key, value),
        { key: TOKEN_KEY, value: token }
    );
}

test('unauthenticated visit to /mission-control-27 redirects to /mission-control-27/login without touching /login', async ({ page }) => {
    await page.goto('/mission-control-27');
    await expect(page).toHaveURL(/\/mission-control-27\/login$/);
    await expect(page.getByRole('heading', { name: 'MISSION CONTROL' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Administrator Sign-In' })).toBeVisible();
    await expect(page.locator('header')).toHaveCount(0);
    await expect(page.locator('canvas')).toHaveCount(0);
});

test('Mission Control pages emit noindex and nofollow robots metadata', async ({ page }) => {
    await page.goto('/mission-control-27/login');
    const robots = await page.locator('meta[name="robots"]').getAttribute('content');
    expect(robots).toContain('noindex');
    expect(robots).toContain('nofollow');
});

test('non-admin account (403) is rejected without exposing dashboard shell or redirecting to participant login', async ({ page }) => {
    await page.route('**/test-api/**', async (route) => {
        const path = new URL(route.request().url()).pathname;
        if (path.endsWith('/admin/me')) {
            return route.fulfill({
                status: 403,
                json: { status: 'fail', message: 'Participant accounts cannot access Mission Control.' },
            });
        }
        return route.fulfill({ status: 404, json: { status: 'fail', message: 'Route not found' } });
    });

    await seedAdminToken(page, 'synthetic-participant-token');
    await page.goto('/mission-control-27');

    await expect(page).toHaveURL(/\/mission-control-27$/);
    await expect(page.getByRole('heading', { name: 'Administrator Access Denied (403)' })).toBeVisible();
    await expect(page.getByText('Participant accounts cannot access Mission Control.')).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Mission Control sections' })).toHaveCount(0);
    await expect(page.locator('header')).toHaveCount(0);
});

test('backend unavailable (404/503) fails closed and blocks dashboard access', async ({ page }) => {
    await page.route('**/test-api/**', async (route) => {
        const path = new URL(route.request().url()).pathname;
        if (path.endsWith('/admin/me')) {
            return route.fulfill({
                status: 404,
                json: { status: 'fail', message: 'Route not found' },
            });
        }
        return route.fulfill({ status: 404, json: { status: 'fail', message: 'Route not found' } });
    });

    await seedAdminToken(page, 'synthetic-admin-token');
    await page.goto('/mission-control-27');

    await expect(page.getByRole('heading', { name: 'Administrator Verification Unavailable' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Retry Verification' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Mission Control sections' })).toHaveCount(0);
});

test('expired admin session (401) clears token and redirects to /mission-control-27/login?reason=session-expired', async ({ page }) => {
    await page.route('**/test-api/**', async (route) => {
        const path = new URL(route.request().url()).pathname;
        if (path.endsWith('/admin/me')) {
            return route.fulfill({
                status: 401,
                json: { status: 'fail', message: 'Token expired' },
            });
        }
        return route.fulfill({ status: 404, json: { status: 'fail', message: 'Route not found' } });
    });

    await seedAdminToken(page, 'synthetic-expired-token');
    await page.goto('/mission-control-27');

    await expect(page).toHaveURL(/\/mission-control-27\/login\?reason=session-expired$/);
    await expect(page.getByText('Your administrator session expired.')).toBeVisible();
    expect(await page.evaluate((key) => localStorage.getItem(key), TOKEN_KEY)).toBeNull();
});

test('authorized admin accesses Mission Control, navigates all sections, uses native cursor, and logs out cleanly', async ({ page }) => {
    await page.route('**/test-api/**', async (route) => {
        const path = new URL(route.request().url()).pathname;
        if (path.endsWith('/admin/me')) {
            return route.fulfill({
                json: {
                    status: 'success',
                    data: {
                        admin: {
                            id: 'admin-1',
                            email: 'organizer@example.test',
                            fullName: 'Lead Organizer',
                            role: 'ADMIN',
                        },
                    },
                },
            });
        }
        return route.fulfill({ status: 404, json: { status: 'fail', message: 'Unexpected route' } });
    });

    await seedAdminToken(page, 'synthetic-valid-admin-token');
    await page.goto('/mission-control-27');

    await expect(page.getByRole('heading', { name: 'MISSION CONTROL' })).toBeVisible();
    await expect(page.getByText('HACKaMINeD 2.0 — 2027')).toBeVisible();
    await expect(page.getByRole('complementary', { name: 'Mission Control sidebar' }).getByText('organizer@example.test')).toBeVisible();
    await expect(page.locator('header nav')).toHaveCount(0);
    await expect(page.locator('a[href="/contact"]')).toHaveCount(0);
    await expect(page.locator('canvas')).toHaveCount(0);

    const cursorStyle = await page.evaluate(() => getComputedStyle(document.querySelector('main')!).cursor);
    expect(cursorStyle).toBe('auto');

    for (const [label, query] of [
        ['Form Controls', 'controls'],
        ['Track Analytics', 'tracks'],
        ['Google Sheets Sync', 'sheets'],
        ['Activity Logs', 'activity'],
        ['Overview', 'overview'],
    ] as const) {
        await page.getByRole('button', { name: label, exact: true }).click();
        await expect(page).toHaveURL(new RegExp(`section=${query}$`));
        await expect(page.getByRole('heading', { level: 2, name: label })).toBeVisible();
    }

    await page.getByRole('button', { name: 'Logout' }).click();
    await expect(page).toHaveURL(/\/mission-control-27\/login\?reason=logged-out$/);
    await expect(page.getByText('You have been signed out of Mission Control.')).toBeVisible();
    expect(await page.evaluate((key) => localStorage.getItem(key), TOKEN_KEY)).toBeNull();
});

test('public chrome remains active on public pages and is never added to public navigation', async ({ page }) => {
    await page.goto('/contact');
    const navLinks = await page.locator('header nav a').allTextContents();
    expect(navLinks.join(' ')).not.toContain('mission-control');
    expect(navLinks.join(' ')).not.toContain('MISSION CONTROL');
    await expect(page.locator('header')).toBeVisible();

    await page.goto('/mission-control-270');
    await expect(page.locator('header')).toBeVisible();
});

test('login page redirects verified admins straight to /mission-control-27 and rejects 403/404 accounts cleanly', async ({ page }) => {
    let mode: 'admin' | 'forbidden' | 'unavailable' = 'forbidden';
    await page.route('**/test-api/**', async (route) => {
        const path = new URL(route.request().url()).pathname;
        if (path.endsWith('/admin/me')) {
            if (mode === 'forbidden') {
                return route.fulfill({ status: 403, json: { status: 'fail', message: 'Not an admin' } });
            }
            if (mode === 'unavailable') {
                return route.fulfill({ status: 404, json: { status: 'fail', message: 'Route not found' } });
            }
            return route.fulfill({
                json: {
                    status: 'success',
                    data: { admin: { id: 'admin-1', email: 'organizer@example.test', fullName: 'Lead Organizer', role: 'ADMIN' } },
                },
            });
        }
        return route.fulfill({ status: 404, json: { status: 'fail', message: 'Unexpected route' } });
    });

    await seedAdminToken(page, 'synthetic-token');
    await page.goto('/mission-control-27/login');
    await expect(page.locator('main').getByRole('alert')).toContainText('Not an admin');
    await expect(page.getByRole('button', { name: 'Clear Existing Session' })).toBeVisible();

    mode = 'unavailable';
    await page.reload();
    await expect(page.locator('main').getByRole('alert')).toContainText('not available yet');
    await expect(page.getByRole('button', { name: 'Retry Verification' })).toBeVisible();

    mode = 'admin';
    await page.getByRole('button', { name: 'Retry Verification' }).click();
    await expect(page).toHaveURL(/\/mission-control-27$/);
    await expect(page.getByRole('heading', { name: 'MISSION CONTROL' })).toBeVisible();
});

for (const [width, height] of VIEWPORTS) {
    test(`Mission Control dashboard renders without horizontal overflow at ${width}x${height}`, async ({ page }) => {
        await page.route('**/test-api/**', async (route) => {
            const path = new URL(route.request().url()).pathname;
            if (path.endsWith('/admin/me')) {
                return route.fulfill({
                    json: {
                        status: 'success',
                        data: {
                            admin: {
                                id: 'admin-1',
                                email: 'organizer@example.test',
                                fullName: 'Lead Organizer',
                                role: 'ADMIN',
                            },
                        },
                    },
                });
            }
            return route.fulfill({ status: 404, json: { status: 'fail', message: 'Unexpected route' } });
        });

        await page.setViewportSize({ width, height });
        await seedAdminToken(page, 'synthetic-valid-admin-token');
        await page.goto('/mission-control-27');
        await expect(page.getByRole('heading', { name: 'MISSION CONTROL' })).toBeVisible();

        if (width < 1024) {
            const toggle = page.getByRole('button', { name: 'Open navigation menu' });
            await expect(toggle).toBeVisible();
            await toggle.click();
            await expect(toggle).toHaveAttribute('aria-expanded', 'true');
            await expect(page.getByRole('button', { name: 'Form Controls', exact: true })).toBeVisible();
            // Escape closes mobile drawer and restores focus to menu toggle
            await page.keyboard.press('Escape');
            await expect(toggle).toHaveAttribute('aria-expanded', 'false');
            await expect(toggle).toBeFocused();

            await toggle.click();
            await page.getByRole('button', { name: 'Form Controls', exact: true }).click();
            await expect(page.getByRole('heading', { level: 2, name: 'Form Controls' })).toBeVisible();
        }

        const overflow = await page.evaluate(() => ({
            scrollWidth: document.documentElement.scrollWidth,
            innerWidth: window.innerWidth,
        }));
        expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth);
    });
}
