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

type ControlKey = 'registration' | 'teamFormation' | 'trackSelection' | 'finalSubmission';
type ControlMode = 'MANUAL_OPEN' | 'MANUAL_CLOSED' | 'SCHEDULED';

interface MockControl {
    key: ControlKey;
    effectiveOpen: boolean;
    mode: ControlMode;
    openAt: string | null;
    closeAt: string | null;
    updatedAt: string | null;
    updatedBy: { email: string; fullName: string } | null;
    version: number;
}

function makeInitialControls(): Record<ControlKey, MockControl> {
    return {
        registration: {
            key: 'registration',
            effectiveOpen: true,
            mode: 'MANUAL_OPEN',
            openAt: null,
            closeAt: null,
            updatedAt: '2026-12-23T10:00:00.000Z',
            updatedBy: { email: 'lead@example.test', fullName: 'Lead Organizer' },
            version: 1,
        },
        teamFormation: {
            key: 'teamFormation',
            effectiveOpen: false,
            mode: 'MANUAL_CLOSED',
            openAt: null,
            closeAt: null,
            updatedAt: '2026-12-23T10:05:00.000Z',
            updatedBy: { email: 'lead@example.test', fullName: 'Lead Organizer' },
            version: 2,
        },
        trackSelection: {
            key: 'trackSelection',
            effectiveOpen: false,
            mode: 'SCHEDULED',
            openAt: '2027-01-10T04:30:00.000Z',
            closeAt: '2027-01-12T12:30:00.000Z',
            updatedAt: '2026-12-23T10:10:00.000Z',
            updatedBy: { email: 'ops@example.test', fullName: 'Ops Admin' },
            version: 3,
        },
        finalSubmission: {
            key: 'finalSubmission',
            effectiveOpen: false,
            mode: 'MANUAL_CLOSED',
            openAt: null,
            closeAt: null,
            updatedAt: '2026-12-23T10:15:00.000Z',
            updatedBy: { email: 'ops@example.test', fullName: 'Ops Admin' },
            version: 1,
        },
    };
}

async function seedAdminSession(page: Page) {
    await page.goto('/contact');
    await page.evaluate((key) => localStorage.setItem(key, 'synthetic-admin-token'), TOKEN_KEY);
}

async function setupControlsMock(
    page: Page,
    options: {
        serverTime?: string;
        getControlsMode?: 'ok' | 'unavailable' | 'forbidden';
        patchBehavior?: 'ok' | 'error' | 'conflict' | 'forbidden' | 'expired' | 'slow';
    } = {}
) {
    const controls = makeInitialControls();
    const serverTime = options.serverTime ?? '2026-12-23T12:00:00.000Z';
    let getMode = options.getControlsMode ?? 'ok';
    let patchBehavior = options.patchBehavior ?? 'ok';
    const patchRequests: Array<{ key: string; body: Record<string, unknown> }> = [];
    let releaseSlowPatch: (() => void) | null = null;
    let slowPatchStarted: (() => void) | null = null;
    const slowPatchReady = new Promise<void>((resolve) => {
        slowPatchStarted = resolve;
    });

    await page.route('**/test-api/**', async (route) => {
        const request = route.request();
        const url = new URL(request.url());
        const path = url.pathname;

        if (path.endsWith('/admin/me')) {
            return route.fulfill({
                json: {
                    status: 'success',
                    data: {
                        admin: {
                            id: 'admin-1',
                            email: 'lead@example.test',
                            fullName: 'Lead Organizer',
                            role: 'ADMIN',
                        },
                    },
                },
            });
        }

        if (path.endsWith('/admin/controls') && request.method() === 'GET') {
            if (getMode === 'unavailable') {
                return route.fulfill({ status: 404, json: { status: 'fail', message: 'Route not found' } });
            }
            if (getMode === 'forbidden') {
                return route.fulfill({ status: 403, json: { status: 'fail', message: 'Admin permission revoked' } });
            }
            return route.fulfill({
                json: {
                    status: 'success',
                    data: {
                        serverTime,
                        displayTimezone: 'Asia/Kolkata',
                        controls,
                    },
                },
            });
        }

        const patchMatch = /\/admin\/controls\/(registration|teamFormation|trackSelection|finalSubmission)$/.exec(path);
        if (patchMatch && request.method() === 'PATCH') {
            const key = patchMatch[1] as ControlKey;
            const body = request.postDataJSON() as Record<string, unknown>;
            patchRequests.push({ key, body });

            if (patchBehavior === 'slow') {
                slowPatchStarted?.();
                await new Promise<void>((resolve) => {
                    releaseSlowPatch = resolve;
                });
            }
            if (patchBehavior === 'expired') {
                return route.fulfill({ status: 401, json: { status: 'fail', message: 'Session expired' } });
            }
            if (patchBehavior === 'forbidden') {
                return route.fulfill({ status: 403, json: { status: 'fail', message: 'Not authorized' } });
            }
            if (patchBehavior === 'error') {
                return route.fulfill({ status: 500, json: { status: 'fail', message: 'Database write failed' } });
            }
            if (patchBehavior === 'conflict') {
                controls[key] = {
                    ...controls[key],
                    mode: 'MANUAL_OPEN',
                    effectiveOpen: true,
                    version: controls[key].version + 1,
                    updatedAt: '2026-12-23T12:05:00.000Z',
                    updatedBy: { email: 'co-admin@example.test', fullName: 'Co-Admin' },
                };
                return route.fulfill({
                    status: 409,
                    json: {
                        status: 'fail',
                        message: 'Settings were modified by another administrator (Co-Admin).',
                    },
                });
            }

            const mode = body.mode as ControlMode;
            const openAt = (body.openAt as string | null) ?? null;
            const closeAt = (body.closeAt as string | null) ?? null;
            const nowMs = Date.parse(serverTime);
            const effectiveOpen =
                mode === 'MANUAL_OPEN'
                    ? true
                    : mode === 'MANUAL_CLOSED'
                    ? false
                    : Boolean(openAt && closeAt && nowMs >= Date.parse(openAt) && nowMs < Date.parse(closeAt));

            controls[key] = {
                key,
                mode,
                openAt,
                closeAt,
                effectiveOpen,
                updatedAt: '2026-12-23T12:01:00.000Z',
                updatedBy: { email: 'lead@example.test', fullName: 'Lead Organizer' },
                version: controls[key].version + 1,
            };

            return route.fulfill({
                json: {
                    status: 'success',
                    data: {
                        serverTime,
                        control: controls[key],
                    },
                },
            });
        }

        return route.fulfill({ status: 404, json: { status: 'fail', message: 'Unexpected route' } });
    });

    return {
        controls,
        patchRequests,
        setGetMode: (m: 'ok' | 'unavailable' | 'forbidden') => {
            getMode = m;
        },
        setPatchBehavior: (b: 'ok' | 'error' | 'conflict' | 'forbidden' | 'expired' | 'slow') => {
            patchBehavior = b;
        },
        waitForSlowPatch: () => slowPatchReady,
        releaseSlowPatch: () => releaseSlowPatch?.(),
    };
}

test('loads all four independent control cards with status, audit metadata, and UTC conversion', async ({ page }) => {
    await setupControlsMock(page);
    await seedAdminSession(page);
    await page.goto('/mission-control-27?section=controls');

    for (const title of [
        'Participant Registration',
        'Team Formation',
        'Track Selection',
        'Final Project Submission',
    ]) {
        await expect(page.getByRole('heading', { level: 3, name: title })).toBeVisible();
    }

    const regCard = page.getByRole('article', { name: 'Participant Registration' });
    await expect(regCard.getByText('Effective: Open')).toBeVisible();
    await expect(regCard.getByText('Lead Organizer (lead@example.test)')).toBeVisible();

    const trackCard = page.getByRole('article', { name: 'Track Selection' });
    await expect(trackCard.getByLabel(/Opening Date & Time/)).toHaveValue('2027-01-10T10:00');
    await expect(trackCard.getByLabel(/Closing Date & Time/)).toHaveValue('2027-01-12T18:00');
});

test('opens, closes, and schedules each control with IST-to-UTC conversion and confirmation dialog', async ({ page }) => {
    const mock = await setupControlsMock(page);
    await seedAdminSession(page);
    await page.goto('/mission-control-27?section=controls');

    // 1. Open Team Formation immediately
    const teamCard = page.getByRole('article', { name: 'Team Formation' });
    await teamCard.getByRole('radio', { name: 'Manual Open' }).check();
    await teamCard.getByRole('button', { name: 'Save Changes' }).click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('Team Formation', { exact: true })).toBeVisible();
    await expect(dialog.getByText('Manual Closed · Closed')).toBeVisible();
    await expect(dialog.getByText('Manual Open · Open (Override)')).toBeVisible();
    await dialog.getByRole('button', { name: 'Confirm Change' }).click();

    await expect(dialog).toBeHidden();
    await expect(teamCard.getByText('Effective: Open')).toBeVisible();
    expect(mock.patchRequests[0]).toEqual({
        key: 'teamFormation',
        body: { mode: 'MANUAL_OPEN', openAt: null, closeAt: null, expectedVersion: 2 },
    });

    // 2. Close Participant Registration immediately
    const regCard = page.getByRole('article', { name: 'Participant Registration' });
    await regCard.getByRole('radio', { name: 'Manual Closed' }).check();
    await regCard.getByRole('button', { name: 'Save Changes' }).click();
    await dialog.getByRole('button', { name: 'Confirm Change' }).click();
    await expect(regCard.getByText('Effective: Closed')).toBeVisible();

    // 3. Schedule Track Selection (IST -> UTC conversion)
    const trackCard = page.getByRole('article', { name: 'Track Selection' });
    await trackCard.getByLabel(/Opening Date & Time/).fill('2027-01-11T09:30');
    await trackCard.getByLabel(/Closing Date & Time/).fill('2027-01-13T21:45');
    await expect(
        trackCard.getByText('UTC ISO: 2027-01-11T04:00:00.000Z → 2027-01-13T16:15:00.000Z')
    ).toBeVisible();
    await trackCard.getByRole('button', { name: 'Save Changes' }).click();
    await dialog.getByRole('button', { name: 'Confirm Change' }).click();

    expect(mock.patchRequests[2]).toEqual({
        key: 'trackSelection',
        body: {
            mode: 'SCHEDULED',
            openAt: '2027-01-11T04:00:00.000Z',
            closeAt: '2027-01-13T16:15:00.000Z',
            expectedVersion: 3,
        },
    });

    // 4. Schedule Final Project Submission (currently active window relative to serverTime)
    const finalCard = page.getByRole('article', { name: 'Final Project Submission' });
    await finalCard.getByRole('radio', { name: 'Scheduled' }).check();
    await finalCard.getByLabel(/Opening Date & Time/).fill('2026-12-23T15:00');
    await finalCard.getByLabel(/Closing Date & Time/).fill('2026-12-25T23:00');
    await finalCard.getByRole('button', { name: 'Save Changes' }).click();
    await dialog.getByRole('button', { name: 'Confirm Change' }).click();
    await expect(finalCard.getByText('Effective: Open')).toBeVisible();
});

test('validates missing schedule, close <= open, past schedule warning, cancellation, and reset', async ({ page }) => {
    const mock = await setupControlsMock(page);
    await seedAdminSession(page);
    await page.goto('/mission-control-27?section=controls');

    const finalCard = page.getByRole('article', { name: 'Final Project Submission' });
    await finalCard.getByRole('radio', { name: 'Scheduled' }).check();

    // Missing timestamps in Scheduled mode
    await expect(finalCard.getByText('Opening date and time (IST) are required in Scheduled mode.')).toBeVisible();
    await expect(finalCard.getByText('Closing date and time (IST) are required in Scheduled mode.')).toBeVisible();
    await expect(finalCard.getByRole('button', { name: 'Save Changes' })).toBeDisabled();

    // Closing time before opening time
    await finalCard.getByLabel(/Opening Date & Time/).fill('2027-01-15T10:00');
    await finalCard.getByLabel(/Closing Date & Time/).fill('2027-01-15T09:00');
    await expect(finalCard.getByText('Closing time must be strictly after opening time.')).toBeVisible();
    await expect(finalCard.getByRole('button', { name: 'Save Changes' })).toBeDisabled();

    // Past closing time warning
    await finalCard.getByLabel(/Opening Date & Time/).fill('2026-12-20T10:00');
    await finalCard.getByLabel(/Closing Date & Time/).fill('2026-12-21T10:00');
    await expect(finalCard.getByText(/Past schedule:/)).toBeVisible();
    await expect(finalCard.getByRole('button', { name: 'Save Changes' })).toBeEnabled();

    // Cancel confirmation dialog -> no PATCH sent, unsaved draft preserved
    await finalCard.getByRole('button', { name: 'Save Changes' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toBeHidden();
    expect(mock.patchRequests).toHaveLength(0);
    await expect(finalCard.getByText('Unsaved changes', { exact: true })).toBeVisible();

    // Reset unsaved changes restores original server values
    await finalCard.getByRole('button', { name: 'Reset Unsaved Changes' }).click();
    await expect(finalCard.getByText('Unsaved changes', { exact: true })).toHaveCount(0);
    await expect(finalCard.getByLabel(/Opening Date & Time/)).toHaveValue('');
});

test('keeps edits independent across cards and prevents duplicate confirmation clicks', async ({ page }) => {
    const mock = await setupControlsMock(page, { patchBehavior: 'slow' });
    await seedAdminSession(page);
    await page.goto('/mission-control-27?section=controls');

    // Leave Registration dirty
    const regCard = page.getByRole('article', { name: 'Participant Registration' });
    await regCard.getByRole('radio', { name: 'Manual Closed' }).check();
    await expect(regCard.getByText('Unsaved changes', { exact: true })).toBeVisible();

    // Save Team Formation with slow response and verify duplicate-click lock
    const teamCard = page.getByRole('article', { name: 'Team Formation' });
    await teamCard.getByRole('radio', { name: 'Manual Open' }).check();
    await teamCard.getByRole('button', { name: 'Save Changes' }).click();

    const dialog = page.getByRole('dialog');
    const confirmBtn = dialog.getByRole('button', { name: 'Confirm Change' });
    await confirmBtn.click();
    await mock.waitForSlowPatch();

    await expect(dialog.getByRole('button', { name: 'Saving Changes…' })).toBeDisabled();
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(mock.patchRequests).toHaveLength(1);

    mock.releaseSlowPatch();
    await expect(dialog).toBeHidden();
    await expect(teamCard.getByText('Effective: Open')).toBeVisible();
    // Registration unsaved edit must still be preserved
    await expect(regCard.getByText('Unsaved changes', { exact: true })).toBeVisible();
});

test('handles HTTP 409 concurrency conflict without overwriting changes and supports reloading latest settings', async ({ page }) => {
    const mock = await setupControlsMock(page, { patchBehavior: 'conflict' });
    await seedAdminSession(page);
    await page.goto('/mission-control-27?section=controls');

    const teamCard = page.getByRole('article', { name: 'Team Formation' });
    await teamCard.getByRole('radio', { name: 'Scheduled' }).check();
    await teamCard.getByLabel(/Opening Date & Time/).fill('2027-01-05T10:00');
    await teamCard.getByLabel(/Closing Date & Time/).fill('2027-01-07T18:00');
    await teamCard.getByRole('button', { name: 'Save Changes' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Confirm Change' }).click();

    // Conflict message shown and unsaved schedule preserved
    await expect(teamCard.getByText(/Settings were modified by another administrator/)).toBeVisible();
    await expect(teamCard.getByLabel(/Opening Date & Time/)).toHaveValue('2027-01-05T10:00');
    await expect(teamCard.getByRole('button', { name: 'Reload Latest Settings' })).toBeVisible();

    // Reload latest settings updates to v3 (Co-Admin)
    mock.setPatchBehavior('ok');
    await teamCard.getByRole('button', { name: 'Reload Latest Settings' }).click();
    await expect(teamCard.getByText('v3')).toBeVisible();
    await expect(teamCard.getByText('Co-Admin (co-admin@example.test)')).toBeVisible();
});

test('handles backend 500 errors, unavailable controls state with retry, 403 rejection, and 401 session expiration', async ({ page }) => {
    const mock = await setupControlsMock(page, { getControlsMode: 'unavailable' });
    await seedAdminSession(page);
    await page.goto('/mission-control-27?section=controls');

    // Unavailable fail-closed state
    await expect(page.getByRole('heading', { name: 'Form Controls Unavailable' })).toBeVisible();
    await expect(page.getByRole('article')).toHaveCount(0);

    // Retry succeeds when backend recovers
    mock.setGetMode('ok');
    await page.getByRole('button', { name: 'Retry Loading Controls' }).click();
    await expect(page.getByRole('heading', { level: 3, name: 'Participant Registration' })).toBeVisible();

    // 500 error during PATCH preserves draft and shows error without false success
    mock.setPatchBehavior('error');
    const finalCard = page.getByRole('article', { name: 'Final Project Submission' });
    await finalCard.getByRole('radio', { name: 'Manual Open' }).check();
    await finalCard.getByRole('button', { name: 'Save Changes' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Confirm Change' }).click();
    await expect(finalCard.getByText('Database write failed')).toBeVisible();
    await expect(finalCard.getByText('Effective: Closed')).toBeVisible();
    await expect(finalCard.getByText('Unsaved changes', { exact: true })).toBeVisible();

    // 403 on PATCH transitions to Access Denied gate
    mock.setPatchBehavior('forbidden');
    await finalCard.getByRole('button', { name: 'Save Changes' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Confirm Change' }).click();
    await expect(page.getByRole('heading', { name: 'Administrator Access Denied (403)' })).toBeVisible();

    // 401 on PATCH clears token and redirects to Mission Control login
    mock.setPatchBehavior('expired');
    await seedAdminSession(page);
    await page.goto('/mission-control-27?section=controls');
    const regCard = page.getByRole('article', { name: 'Participant Registration' });
    await regCard.getByRole('radio', { name: 'Manual Closed' }).check();
    await regCard.getByRole('button', { name: 'Save Changes' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Confirm Change' }).click();
    await expect(page).toHaveURL(/\/mission-control-27\/login\?reason=session-expired$/);
});

for (const [width, height] of VIEWPORTS) {
    test(`Form Controls render without horizontal overflow and use correct column count at ${width}x${height}`, async ({ page }) => {
        await setupControlsMock(page);
        await page.setViewportSize({ width, height });
        await seedAdminSession(page);
        await page.goto('/mission-control-27?section=controls');

        await expect(page.getByRole('heading', { level: 3, name: 'Participant Registration' })).toBeVisible();
        await expect(page.getByRole('heading', { level: 3, name: 'Final Project Submission' })).toBeVisible();

        const layout = await page.evaluate(() => {
            const regBox = document.querySelector('article[aria-labelledby="control-title-registration"]')?.getBoundingClientRect();
            const teamBox = document.querySelector('article[aria-labelledby="control-title-teamFormation"]')?.getBoundingClientRect();
            return {
                scrollWidth: document.documentElement.scrollWidth,
                innerWidth: window.innerWidth,
                regTop: regBox?.top ?? 0,
                teamTop: teamBox?.top ?? 0,
                regLeft: regBox?.left ?? 0,
                teamLeft: teamBox?.left ?? 0,
            };
        });

        expect(layout.scrollWidth).toBeLessThanOrEqual(layout.innerWidth);
        if (width >= 1024) {
            expect(Math.abs(layout.regTop - layout.teamTop)).toBeLessThan(10);
            expect(layout.teamLeft).toBeGreaterThan(layout.regLeft);
        } else {
            expect(layout.teamTop).toBeGreaterThan(layout.regTop);
        }
    });
}
