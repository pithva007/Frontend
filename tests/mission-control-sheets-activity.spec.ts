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

function makeSyncSnapshot() {
    return {
        serverTime: '2026-12-23T13:30:00.000Z',
        summary: {
            configuredSpreadsheets: 5,
            connectedSpreadsheets: 3,
            synced: 24,
            pending: 4,
            failed: 3,
            lastSuccessAt: '2026-12-23T13:10:00.000Z',
        },
        spreadsheets: [
            {
                trackId: 'TRK-01',
                trackName: 'Agentic AI Systems',
                spreadsheetTitle: 'HackaMined 2027 - Agentic AI',
                status: 'CONNECTED',
                syncStatus: 'SYNCED',
                syncedCount: 10,
                pendingCount: 0,
                failedCount: 0,
                lastSyncedAt: '2026-12-23T13:10:00.000Z',
            },
            {
                trackId: 'TRK-02',
                trackName: 'Zero-Trust FinTech',
                spreadsheetTitle: 'HackaMined 2027 - FinTech',
                status: 'PROCESSING',
                syncStatus: 'PROCESSING',
                syncedCount: 8,
                pendingCount: 4,
                failedCount: 0,
                lastSyncedAt: '2026-12-23T13:05:00.000Z',
            },
            {
                trackId: 'TRK-03',
                trackName: 'Clinical Diagnostics',
                spreadsheetTitle: 'HackaMined 2027 - HealthTech',
                status: 'ERROR',
                syncStatus: 'FAILED',
                syncedCount: 6,
                pendingCount: 0,
                failedCount: 3,
                lastSyncedAt: '2026-12-23T12:45:00.000Z',
            },
            {
                trackId: 'TRK-04',
                trackName: 'Space Telemetry',
                spreadsheetTitle: 'HackaMined 2027 - Space',
                status: 'UNAVAILABLE',
                syncStatus: 'UNAVAILABLE',
                syncedCount: 0,
                pendingCount: 0,
                failedCount: 0,
                lastSyncedAt: null,
            },
            {
                trackId: 'TRK-05',
                trackName: 'Open Wildcard Lab',
                spreadsheetTitle: '',
                status: 'NOT_CONFIGURED',
                syncStatus: 'NOT_CONFIGURED',
                syncedCount: 0,
                pendingCount: 0,
                failedCount: 0,
                lastSyncedAt: null,
            },
        ],
        failures: [
            {
                recordId: 'rec-1',
                teamId: 'team-101',
                teamCode: 'HM-101',
                teamName: 'Quantum Builders',
                trackId: 'TRK-03',
                trackName: 'Clinical Diagnostics',
                stage: 'TRACK_SELECTED',
                errorMessage: 'Google API quota exceeded Bearer ya29.secretTokenValue1234567890\n    at syncSheet (/srv/sheets.js:42:11)',
                retryable: true,
                attempts: 2,
                updatedAt: '2026-12-23T12:50:00.000Z',
            },
            {
                recordId: 'rec-2',
                teamId: 'team-102',
                teamCode: 'HM-102',
                teamName: 'Circuit Crew',
                trackId: 'TRK-03',
                trackName: 'Clinical Diagnostics',
                stage: 'FINAL_SUBMITTED',
                errorMessage: 'Temporary 503 upstream timeout from spreadsheet endpoint',
                retryable: true,
                attempts: 1,
                updatedAt: '2026-12-23T12:55:00.000Z',
            },
            {
                recordId: 'rec-3',
                teamId: 'team-103',
                teamCode: 'HM-103',
                teamName: 'Legacy Schema Team',
                trackId: 'TRK-02',
                trackName: 'Zero-Trust FinTech',
                stage: 'FINAL_SUBMITTED',
                errorMessage: 'Permanent validation rejection: missing required column mapping',
                retryable: false,
                attempts: 5,
                updatedAt: '2026-12-23T12:40:00.000Z',
            },
        ],
    };
}

function makeActivityLogs(page: number, limit: number, action?: string) {
    const allItems = [
        {
            id: 'log-1',
            action: 'REG_OPENED',
            actorEmail: 'lead@example.test',
            actorName: 'Lead Organizer',
            resource: 'event_control:registration',
            previousValue: '{"mode":"MANUAL_CLOSED","effectiveOpen":false}',
            newValue: '{"mode":"MANUAL_OPEN","effectiveOpen":true,"token":"should-be-redacted"}',
            timestamp: '2026-12-23T10:00:00.000Z',
        },
        {
            id: 'log-2',
            action: 'TRACK_SELECTION_SCHEDULE_UPDATED',
            actorEmail: 'ops@example.test',
            actorName: 'Ops Admin',
            resource: 'event_control:trackSelection',
            previousValue: '2027-01-10T04:30:00.000Z',
            newValue: '2027-01-11T04:00:00.000Z',
            timestamp: '2026-12-23T11:00:00.000Z',
        },
        {
            id: 'log-3',
            action: 'SHEETS_RETRY',
            actorEmail: 'lead@example.test',
            actorName: 'Lead Organizer',
            resource: 'sheets_record:rec-1',
            previousValue: 'FAILED',
            newValue: 'PENDING',
            timestamp: '2026-12-23T12:00:00.000Z',
        },
        {
            id: 'log-4',
            action: 'SHEETS_RETRY_BULK',
            actorEmail: 'ops@example.test',
            actorName: 'Ops Admin',
            resource: 'sheets_bulk:2_records',
            previousValue: '2 FAILED',
            newValue: '1 SYNCED, 1 QUEUED',
            timestamp: '2026-12-23T12:30:00.000Z',
        },
        ...Array.from({ length: 8 }, (_, idx) => ({
            id: `log-extra-${idx + 1}`,
            action: idx % 2 === 0 ? 'TEAM_OPENED' : 'FINAL_SUBMISSION_CLOSED',
            actorEmail: 'lead@example.test',
            actorName: 'Lead Organizer',
            resource: idx % 2 === 0 ? 'event_control:teamFormation' : 'event_control:finalSubmission',
            previousValue: 'MANUAL_CLOSED',
            newValue: 'MANUAL_OPEN',
            timestamp: `2026-12-23T09:${String(10 + idx).padStart(2, '0')}:00.000Z`,
        })),
    ];

    const filtered = action ? allItems.filter((item) => item.action === action) : allItems;
    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const start = (page - 1) * limit;
    const items = filtered.slice(start, start + limit);

    return {
        items,
        pagination: { page, limit, total, totalPages },
    };
}

async function seedAdmin(page: Page) {
    await page.goto('/contact');
    await page.evaluate((key) => localStorage.setItem(key, 'synthetic-admin-token'), TOKEN_KEY);
}

test('renders Sheets Sync summary, spreadsheet statuses, sanitized errors, search, sorting, and filtering', async ({ page }) => {
    const snapshot = makeSyncSnapshot();

    await page.route('**/test-api/**', async (route) => {
        const path = new URL(route.request().url()).pathname;
        if (path.endsWith('/admin/me')) {
            return route.fulfill({
                json: { status: 'success', data: { admin: { id: 'a1', email: 'lead@example.test', fullName: 'Lead Organizer', role: 'ADMIN' } } },
            });
        }
        if (path.endsWith('/admin/sheets-sync')) {
            return route.fulfill({ json: { status: 'success', data: snapshot } });
        }
        return route.fulfill({ status: 404, json: { status: 'fail', message: 'Route not found' } });
    });

    await seedAdmin(page);
    await page.goto('/mission-control-27?section=sheets');

    await expect(page.locator('article').filter({ hasText: 'Configured Spreadsheets' }).first()).toContainText('5');
    await expect(page.locator('article').filter({ hasText: 'Connected Spreadsheets' }).first()).toContainText('3');
    await expect(page.locator('article').filter({ hasText: 'Synced Records' }).first()).toContainText('24');
    await expect(page.locator('article').filter({ hasText: 'Pending Records' }).first()).toContainText('4');
    await expect(page.locator('article').filter({ hasText: 'Failed Records' }).first()).toContainText('3');
    await expect(page.locator('article').filter({ hasText: 'Sync Success Rate' }).first()).toContainText('77.4%');

    // Sanitized error redacts Bearer/Google token and strips stack trace
    await expect(page.getByText(/Google API quota exceeded/)).toBeVisible();
    await expect(page.locator('body')).not.toContainText('ya29.secretTokenValue1234567890');
    await expect(page.locator('body')).not.toContainText('/srv/sheets.js');

    // Non-retryable record has disabled checkbox and shows Not eligible
    const nonRetryRow = page.locator('tbody tr').filter({ hasText: 'Legacy Schema Team' });
    await expect(nonRetryRow.getByRole('checkbox')).toBeDisabled();
    await expect(nonRetryRow.getByText('Not eligible')).toBeVisible();

    // Filter spreadsheets by Processing
    await page.getByLabel('Filter by spreadsheet sync status').selectOption('PROCESSING');
    await expect(page.getByText('Showing 1 of 5 track spreadsheets')).toBeVisible();
    await page.getByLabel('Filter by spreadsheet sync status').selectOption('ALL');

    // Search failed records by team code
    await page.getByLabel('Search failed records by team ID, team name, or track').fill('HM-102');
    await expect(page.getByText('Showing 1 of 3 failed records')).toBeVisible();
});

test('supports individual & bulk retry confirmation, queued status, partial success, duplicate-click lock, and rate limiting', async ({ page }) => {
    const snapshot = makeSyncSnapshot();
    const retryCalls: string[] = [];
    const bulkCalls: string[][] = [];
    let singleBehavior: 'queued' | 'slow' | 'rate-limit' = 'queued';
    const deferred: { release?: () => void; started?: () => void } = {};
    const slowReady = new Promise<void>((r) => { deferred.started = r; });

    await page.route('**/test-api/**', async (route) => {
        const request = route.request();
        const path = new URL(request.url()).pathname;
        if (path.endsWith('/admin/me')) {
            return route.fulfill({
                json: { status: 'success', data: { admin: { id: 'a1', email: 'lead@example.test', fullName: 'Lead Organizer', role: 'ADMIN' } } },
            });
        }
        if (path.endsWith('/admin/sheets-sync') && request.method() === 'GET') {
            return route.fulfill({ json: { status: 'success', data: snapshot } });
        }
        if (path.endsWith('/admin/sheets-sync/retry') && request.method() === 'POST') {
            const body = request.postDataJSON() as { recordId: string };
            retryCalls.push(body.recordId);
            if (singleBehavior === 'slow') {
                deferred.started?.();
                await new Promise<void>((r) => { deferred.release = r; });
            }
            if (singleBehavior === 'rate-limit') {
                return route.fulfill({ status: 429, json: { status: 'fail', message: 'Rate limit exceeded for sync retries.' } });
            }
            return route.fulfill({
                json: {
                    status: 'success',
                    data: {
                        recordId: body.recordId,
                        status: 'QUEUED',
                        message: 'Job accepted into background worker queue.',
                        retriedAt: '2026-12-23T13:31:00.000Z',
                    },
                },
            });
        }
        if (path.endsWith('/admin/sheets-sync/retry-bulk') && request.method() === 'POST') {
            const body = request.postDataJSON() as { recordIds?: string[] };
            bulkCalls.push(body.recordIds ?? []);
            return route.fulfill({
                json: {
                    status: 'success',
                    data: {
                        requested: 2,
                        succeeded: 1,
                        queued: 0,
                        stillFailed: 1,
                        results: [
                            { recordId: 'rec-1', status: 'SYNCED', message: 'Synced', retriedAt: '2026-12-23T13:32:00.000Z' },
                            { recordId: 'rec-2', status: 'FAILED', message: 'Timeout', retriedAt: '2026-12-23T13:32:00.000Z' },
                        ],
                    },
                },
            });
        }
        return route.fulfill({ status: 404, json: { status: 'fail', message: 'Route not found' } });
    });

    await seedAdmin(page);
    await page.goto('/mission-control-27?section=sheets');

    // Cancel confirmation sends 0 requests
    const row1 = page.locator('tbody tr').filter({ hasText: 'Quantum Builders' });
    await row1.getByRole('button', { name: 'Retry', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('1 eligible record')).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    expect(retryCalls).toHaveLength(0);

    // Individual retry returning QUEUED displays Retry Queued (Pending), not Synced
    await row1.getByRole('button', { name: 'Retry', exact: true }).click();
    await dialog.getByRole('button', { name: 'Confirm Retry' }).click();
    await expect(page.getByText(/Retry Queued \(Pending\) for Quantum Builders/)).toBeVisible();
    expect(retryCalls).toEqual(['rec-1']);

    // Duplicate-click prevention on slow retry
    singleBehavior = 'slow';
    await row1.getByRole('button', { name: 'Retry', exact: true }).click();
    await dialog.getByRole('button', { name: 'Confirm Retry' }).click();
    await slowReady;
    await expect(dialog.getByRole('button', { name: 'Dispatching Retry…' })).toBeDisabled();
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    deferred.release?.();
    await expect(dialog).toBeHidden();

    // 429 Rate Limit error surfaced without fake success
    singleBehavior = 'rate-limit';
    await row1.getByRole('button', { name: 'Retry', exact: true }).click();
    await dialog.getByRole('button', { name: 'Confirm Retry' }).click();
    await expect(page.getByText('Rate limit exceeded for sync retries.').first()).toBeVisible();

    // Bulk retry all eligible (excludes non-retryable rec-3) and reports partial success
    await page.getByRole('button', { name: 'Retry All Eligible (2)' }).click();
    await expect(dialog.getByText('2 eligible record(s)')).toBeVisible();
    await dialog.getByRole('button', { name: /Confirm Bulk Retry/ }).click();
    expect(bulkCalls[0]).toEqual(['rec-1', 'rec-2']);
    await expect(
        page.getByLabel('Notifications').getByText(/Partial bulk retry: 1 synced, 0 retry queued \(Pending\), 1 still failed out of 2/)
    ).toBeVisible();
});

test('renders read-only Activity Logs with IST timestamps, redaction, filtering, and server-side pagination', async ({ page }) => {
    const requests: Array<{ page: string | null; limit: string | null; action: string | null }> = [];

    await page.route('**/test-api/**', async (route) => {
        const url = new URL(route.request().url());
        const path = url.pathname;
        if (path.endsWith('/admin/me')) {
            return route.fulfill({
                json: { status: 'success', data: { admin: { id: 'a1', email: 'lead@example.test', fullName: 'Lead Organizer', role: 'ADMIN' } } },
            });
        }
        if (path.endsWith('/admin/activity')) {
            const p = Number(url.searchParams.get('page') ?? '1');
            const l = Number(url.searchParams.get('limit') ?? '20');
            const a = url.searchParams.get('action') ?? undefined;
            requests.push({
                page: url.searchParams.get('page'),
                limit: url.searchParams.get('limit'),
                action: url.searchParams.get('action'),
            });
            return route.fulfill({ json: { status: 'success', data: makeActivityLogs(p, l, a) } });
        }
        return route.fulfill({ status: 404, json: { status: 'fail', message: 'Route not found' } });
    });

    await seedAdmin(page);
    await page.goto('/mission-control-27?section=activity');

    await expect(page.getByRole('heading', { name: 'Audit Trail' })).toBeVisible();
    await expect(page.getByText('Page 1 of 1 · 12 total record(s)')).toBeVisible();
    await expect(page.locator('tbody')).toContainText('IST');
    // Sensitive keys inside JSON audit values must be redacted
    await expect(page.locator('tbody')).toContainText('[REDACTED]');
    await expect(page.locator('tbody')).not.toContainText('should-be-redacted');

    // Read-only guarantee: no Edit or Delete buttons inside table
    await expect(page.locator('tbody').getByRole('button', { name: /edit|delete/i })).toHaveCount(0);

    // Server-side pagination: switch to 10 per page -> Page 1 of 2 -> Next -> Page 2 of 2 -> Previous
    await page.getByLabel('Logs per page').selectOption('10');
    await expect(page.getByText('Page 1 of 2 · 12 total record(s)')).toBeVisible();
    await page.getByRole('button', { name: 'Next →' }).click();
    await expect(page.getByText('Page 2 of 2 · 12 total record(s)')).toBeVisible();
    expect(requests.at(-1)).toEqual({ page: '2', limit: '10', action: null });
    await page.getByRole('button', { name: '← Previous' }).click();
    await expect(page.getByText('Page 1 of 2 · 12 total record(s)')).toBeVisible();

    // Action filter resets page to 1 and queries backend with action param
    await page.getByLabel('Filter by administrative action').selectOption('SHEETS_RETRY');
    await expect(page.getByText('Page 1 of 1 · 1 total record(s)')).toBeVisible();
    expect(requests.at(-1)?.action).toBe('SHEETS_RETRY');
});

test('handles stale data retry disablement, empty sync data, malformed responses, unavailable backend, 403 revocation, and 401 expiry', async ({ page }) => {
    let mode: 'healthy' | 'empty' | 'malformed' | 'unavailable' | 'forbidden' | 'expired' = 'healthy';

    await page.route('**/test-api/**', async (route) => {
        const path = new URL(route.request().url()).pathname;
        if (path.endsWith('/admin/me')) {
            return route.fulfill({
                json: { status: 'success', data: { admin: { id: 'a1', email: 'lead@example.test', fullName: 'Lead Organizer', role: 'ADMIN' } } },
            });
        }
        if (path.endsWith('/admin/sheets-sync')) {
            if (mode === 'healthy') {
                return route.fulfill({ json: { status: 'success', data: makeSyncSnapshot() } });
            }
            if (mode === 'unavailable') return route.fulfill({ status: 404, json: { status: 'fail', message: 'Route not found' } });
            if (mode === 'forbidden') return route.fulfill({ status: 403, json: { status: 'fail', message: 'Forbidden' } });
            if (mode === 'expired') return route.fulfill({ status: 401, json: { status: 'fail', message: 'Expired' } });
            if (mode === 'malformed') {
                return route.fulfill({
                    json: {
                        status: 'success',
                        data: { ...makeSyncSnapshot(), summary: { ...makeSyncSnapshot().summary, failed: -2 } },
                    },
                });
            }
            return route.fulfill({
                json: {
                    status: 'success',
                    data: {
                        serverTime: '2026-12-23T13:30:00.000Z',
                        summary: { synced: 0, pending: 0, failed: 0, lastSuccessAt: null },
                        spreadsheets: [],
                        failures: [],
                    },
                },
            });
        }
        return route.fulfill({ status: 404, json: { status: 'fail', message: 'Route not found' } });
    });

    await seedAdmin(page);
    await page.goto('/mission-control-27?section=sheets');
    await expect(page.getByRole('button', { name: 'Retry All Eligible (2)' })).toBeEnabled();

    // When a background/manual refresh fails, stale data disables retry mutations
    mode = 'unavailable';
    await page.getByRole('button', { name: /Refresh Sync Status/ }).click();
    await expect(page.getByText(/Showing stale synchronization status/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Retry All Eligible (2)' })).toBeDisabled();
    await expect(page.locator('tbody tr').filter({ hasText: 'Quantum Builders' }).getByRole('button', { name: 'Retry', exact: true })).toBeDisabled();

    mode = 'empty';
    await page.getByRole('alert').getByRole('button', { name: 'Retry', exact: true }).click();
    await expect(page.getByText('No track spreadsheets are configured on the backend yet.')).toBeVisible();
    await expect(page.getByText(/No failed synchronization records/)).toBeVisible();

    mode = 'malformed';
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Google Sheets Sync Monitoring Unavailable' })).toBeVisible();
    await expect(page.getByText(/Invalid Google Sheets sync status payload/)).toBeVisible();

    mode = 'unavailable';
    await page.getByRole('button', { name: 'Retry Loading Sync Status' }).click();
    await expect(page.getByRole('heading', { name: 'Google Sheets Sync Monitoring Unavailable' })).toBeVisible();

    mode = 'forbidden';
    await page.getByRole('button', { name: 'Retry Loading Sync Status' }).click();
    await expect(page.getByRole('heading', { name: 'Administrator Access Denied (403)' })).toBeVisible();

    mode = 'expired';
    await seedAdmin(page);
    await page.goto('/mission-control-27?section=sheets');
    await expect(page).toHaveURL(/\/mission-control-27\/login\?reason=session-expired$/);
});

for (const [width, height] of VIEWPORTS) {
    test(`Sheets Sync and Activity Logs render without horizontal overflow at ${width}x${height}`, async ({ page }) => {
        const snapshot = makeSyncSnapshot();
        await page.route('**/test-api/**', async (route) => {
            const path = new URL(route.request().url()).pathname;
            if (path.endsWith('/admin/me')) {
                return route.fulfill({
                    json: { status: 'success', data: { admin: { id: 'a1', email: 'lead@example.test', fullName: 'Lead Organizer', role: 'ADMIN' } } },
                });
            }
            if (path.endsWith('/admin/sheets-sync')) {
                return route.fulfill({ json: { status: 'success', data: snapshot } });
            }
            if (path.endsWith('/admin/activity')) {
                return route.fulfill({ json: { status: 'success', data: makeActivityLogs(1, 20) } });
            }
            return route.fulfill({ status: 404, json: { status: 'fail', message: 'Route not found' } });
        });

        await page.setViewportSize({ width, height });
        await seedAdmin(page);

        await page.goto('/mission-control-27?section=sheets');
        await expect(page.getByRole('heading', { name: 'Track Spreadsheets Status' })).toBeVisible();
        const sheetsOverflow = await page.evaluate(() => ({
            scrollWidth: document.documentElement.scrollWidth,
            innerWidth: window.innerWidth,
        }));
        expect(sheetsOverflow.scrollWidth).toBeLessThanOrEqual(sheetsOverflow.innerWidth);

        await page.goto('/mission-control-27?section=activity');
        await expect(page.getByRole('heading', { name: 'Audit Trail' })).toBeVisible();
        const activityOverflow = await page.evaluate(() => ({
            scrollWidth: document.documentElement.scrollWidth,
            innerWidth: window.innerWidth,
        }));
        expect(activityOverflow.scrollWidth).toBeLessThanOrEqual(activityOverflow.innerWidth);
    });
}
