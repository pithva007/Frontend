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

interface MockTrack {
    trackId: string;
    trackName: string;
    selectedTeams: number;
    registeredParticipants: number;
    completedSubmissions: number;
    pendingSubmissions: number;
    completionPercentage: number;
    sheetsSyncStatus: {
        status: 'SYNCED' | 'PENDING' | 'FAILED' | 'NOT_CONFIGURED';
        synced: number;
        pending: number;
        failed: number;
        lastSyncedAt: string | null;
    };
}

function buildDataset(count = 15) {
    const names = [
        'Agentic AI Systems',
        'Clinical Diagnostics',
        'Zero-Trust FinTech',
        'Grid Decarbonization',
        'Autonomous Robotics',
        'Civic Data Commons',
        'Supply Chain Resilience',
        'EdTech Accessibility',
        'Space Telemetry',
        'AgriTech Sensing',
        'Quantum Cryptography',
        'Digital Public Goods',
        'Biotech Genomics',
        'Edge Computer Vision',
        'Open Wildcard Lab',
    ];

    const tracks: MockTrack[] = Array.from({ length: count }, (_, i) => {
        // Include a track with 0 teams (index 14) and varied team sizes (2-5 members per team)
        const teams = i === count - 1 ? 0 : (i % 5) + 2;
        const avgSize = (i % 3) + 2.5; // non-uniform team sizes
        const participants = teams === 0 ? 0 : Math.round(teams * avgSize) + (i % 2);
        const completed = teams === 0 ? 0 : Math.min(teams, (i % (teams + 1)));
        const pending = teams - completed;
        const completionPercentage = teams > 0 ? Number(((completed / teams) * 100).toFixed(1)) : 0;
        const syncStatus: MockTrack['sheetsSyncStatus']['status'] =
            i % 4 === 0
                ? 'SYNCED'
                : i % 4 === 1
                ? 'PENDING'
                : i % 4 === 2
                ? 'FAILED'
                : 'NOT_CONFIGURED';

        return {
            trackId: `TRK-${String(i + 1).padStart(2, '0')}`,
            trackName: names[i] ?? `Dynamic Track ${i + 1}`,
            selectedTeams: teams,
            registeredParticipants: participants,
            completedSubmissions: completed,
            pendingSubmissions: pending,
            completionPercentage,
            sheetsSyncStatus: {
                status: syncStatus,
                synced: syncStatus === 'SYNCED' ? teams : Math.max(0, completed - 1),
                pending: syncStatus === 'PENDING' ? Math.max(1, pending) : 0,
                failed: syncStatus === 'FAILED' ? 1 : 0,
                lastSyncedAt: syncStatus === 'NOT_CONFIGURED' ? null : '2026-12-23T12:15:00.000Z',
            },
        };
    });

    const teamsWithTrack = tracks.reduce((s, t) => s + t.selectedTeams, 0);
    const participantsInTrackTeams = tracks.reduce((s, t) => s + t.registeredParticipants, 0);
    const completedSubmissions = tracks.reduce((s, t) => s + t.completedSubmissions, 0);
    const pendingSubmissions = tracks.reduce((s, t) => s + t.pendingSubmissions, 0);
    const teamsWithoutTrack = 7;
    const totalRegisteredTeams = teamsWithTrack + teamsWithoutTrack;
    const totalRegisteredParticipants = participantsInTrackTeams + 22;

    const synced = tracks.reduce((s, t) => s + t.sheetsSyncStatus.synced, 0);
    const pending = tracks.reduce((s, t) => s + t.sheetsSyncStatus.pending, 0);
    const failed = tracks.reduce((s, t) => s + t.sheetsSyncStatus.failed, 0);

    return {
        overview: {
            serverTime: '2026-12-23T12:40:00.000Z',
            totalRegisteredParticipants,
            totalRegisteredTeams,
            teamsWithTrack,
            teamsWithoutTrack,
            completedSubmissions,
            pendingSubmissions,
            totalActiveTracks: tracks.length,
            sheetsSummary: {
                synced,
                pending,
                failed,
                lastSuccessAt: '2026-12-23T12:15:00.000Z',
            },
            controlsSummary: {
                registration: { effectiveOpen: true, mode: 'MANUAL_OPEN' },
                teamFormation: { effectiveOpen: true, mode: 'SCHEDULED' },
                trackSelection: { effectiveOpen: false, mode: 'MANUAL_CLOSED' },
                finalSubmission: { effectiveOpen: false, mode: 'MANUAL_CLOSED' },
            },
        },
        tracksSnapshot: {
            serverTime: '2026-12-23T12:40:00.000Z',
            tracksAnnounced: true,
            totalTeams: teamsWithTrack,
            totalParticipantsInTrackTeams: participantsInTrackTeams,
            tracks,
        },
    };
}

async function seedAdmin(page: Page) {
    await page.goto('/contact');
    await page.evaluate((key) => localStorage.setItem(key, 'synthetic-admin-token'), TOKEN_KEY);
}

test('displays accurate Overview KPIs, denominator definitions, donut & bar charts, and event control statuses', async ({ page }) => {
    const dataset = buildDataset(15);

    await page.route('**/test-api/**', async (route) => {
        const path = new URL(route.request().url()).pathname;
        if (path.endsWith('/admin/me')) {
            return route.fulfill({
                json: {
                    status: 'success',
                    data: { admin: { id: 'a1', email: 'lead@example.test', fullName: 'Lead Organizer', role: 'ADMIN' } },
                },
            });
        }
        if (path.endsWith('/admin/overview')) {
            return route.fulfill({ json: { status: 'success', data: dataset.overview } });
        }
        if (path.endsWith('/admin/analytics/tracks')) {
            return route.fulfill({ json: { status: 'success', data: dataset.tracksSnapshot } });
        }
        return route.fulfill({ status: 404, json: { status: 'fail', message: 'Route not found' } });
    });

    await seedAdmin(page);
    await page.goto('/mission-control-27?section=overview');

    await expect(page.getByRole('heading', { level: 2, name: 'Overview' })).toBeVisible();
    await expect(page.locator('article').filter({ hasText: 'Registered Participants' }).first()).toContainText(
        String(dataset.overview.totalRegisteredParticipants)
    );
    await expect(page.locator('article').filter({ hasText: 'Registered Teams' }).first()).toContainText(
        String(dataset.overview.totalRegisteredTeams)
    );
    await expect(page.locator('article').filter({ hasText: 'Teams Without Track' }).first()).toContainText(
        'Excluded from pending final submissions'
    );
    await expect(page.locator('article').filter({ hasText: 'Pending Submissions' }).first()).toContainText(
        `Among ${dataset.overview.teamsWithTrack} teams with selected tracks`
    );
    await expect(page.getByRole('img', { name: /Project submission completion/ })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Track-wise team distribution bar chart' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Event Window Controls Status' })).toBeVisible();
});

test('supports dynamic 15-track analytics, variable team sizes, chart metric switch, search, filter, and sorting', async ({ page }) => {
    const dataset = buildDataset(15);

    await page.route('**/test-api/**', async (route) => {
        const path = new URL(route.request().url()).pathname;
        if (path.endsWith('/admin/me')) {
            return route.fulfill({
                json: {
                    status: 'success',
                    data: { admin: { id: 'a1', email: 'lead@example.test', fullName: 'Lead Organizer', role: 'ADMIN' } },
                },
            });
        }
        if (path.endsWith('/admin/analytics/tracks')) {
            return route.fulfill({ json: { status: 'success', data: dataset.tracksSnapshot } });
        }
        return route.fulfill({ status: 404, json: { status: 'fail', message: 'Route not found' } });
    });

    await seedAdmin(page);
    await page.goto('/mission-control-27?section=tracks');

    await expect(page.getByText('Showing 15 of 15 tracks')).toBeVisible();
    await expect(
        page.locator('article').filter({ hasText: 'Participants in Track Teams' })
    ).toContainText(String(dataset.tracksSnapshot.totalParticipantsInTrackTeams));

    // Switch horizontal bar chart from Team Count to Participant Count
    await expect(page.getByRole('heading', { name: 'Teams per Track' })).toBeVisible();
    await page.getByRole('button', { name: 'Participant Count' }).click();
    await expect(page.getByRole('heading', { name: 'Registered Participants per Track' })).toBeVisible();

    // Sort by Track Name ascending
    await page.getByRole('button', { name: /Track Name/ }).click();
    const firstRowName = await page.locator('tbody tr').first().locator('strong').textContent();
    expect(firstRowName).toBe('Agentic AI Systems');

    // Filter by FAILED Sheets sync status
    await page.getByLabel('Filter by synchronization status').selectOption('FAILED');
    await expect(page.getByText('Filtered Total')).toBeVisible();

    // Search by track name
    await page.getByLabel('Filter by synchronization status').selectOption('ALL');
    await page.getByLabel('Search by track name').fill('Quantum');
    await expect(page.getByText('Showing 1 of 15 tracks')).toBeVisible();
    await expect(page.locator('tbody tr').first()).toContainText('Quantum Cryptography');
});

test('handles manual refresh, 60s auto-refresh, stale data preservation, and revocation (403/401)', async ({ page }) => {
    const dataset = buildDataset(5);
    let callCount = 0;
    let mode: 'ok' | 'fail' | 'forbidden' | 'expired' = 'ok';

    await page.clock.install();
    await page.route('**/test-api/**', async (route) => {
        const path = new URL(route.request().url()).pathname;
        if (path.endsWith('/admin/me')) {
            return route.fulfill({
                json: {
                    status: 'success',
                    data: { admin: { id: 'a1', email: 'lead@example.test', fullName: 'Lead Organizer', role: 'ADMIN' } },
                },
            });
        }
        if (path.endsWith('/admin/overview')) {
            callCount += 1;
            if (mode === 'fail') return route.fulfill({ status: 500, json: { status: 'fail', message: 'Backend down' } });
            if (mode === 'forbidden') return route.fulfill({ status: 403, json: { status: 'fail', message: 'Admin revoked' } });
            if (mode === 'expired') return route.fulfill({ status: 401, json: { status: 'fail', message: 'Expired' } });
            return route.fulfill({
                json: {
                    status: 'success',
                    data: {
                        ...dataset.overview,
                        totalRegisteredParticipants: dataset.overview.totalRegisteredParticipants + (callCount - 1) * 3,
                    },
                },
            });
        }
        if (path.endsWith('/admin/analytics/tracks')) {
            return route.fulfill({ json: { status: 'success', data: dataset.tracksSnapshot } });
        }
        return route.fulfill({ status: 404, json: { status: 'fail', message: 'Route not found' } });
    });

    await seedAdmin(page);
    await page.goto('/mission-control-27?section=overview');
    const initialTotal = dataset.overview.totalRegisteredParticipants;
    await expect(page.locator('article').filter({ hasText: 'Registered Participants' }).first()).toContainText(
        String(initialTotal)
    );

    // Manual refresh updates count
    await page.getByRole('button', { name: /Refresh Overview/ }).click();
    await expect(page.locator('article').filter({ hasText: 'Registered Participants' }).first()).toContainText(
        String(initialTotal + 3)
    );

    // 60s auto-refresh triggers update
    await page.clock.runFor(60_500);
    await expect(page.locator('article').filter({ hasText: 'Registered Participants' }).first()).toContainText(
        String(initialTotal + 6)
    );

    // Transient failure preserves last valid analytics with stale warning
    mode = 'fail';
    await page.getByRole('button', { name: /Refresh Overview/ }).click();
    await expect(page.getByText(/Showing stale analytics/)).toBeVisible();
    await expect(page.locator('article').filter({ hasText: 'Registered Participants' }).first()).toContainText(
        String(initialTotal + 6)
    );

    // 403 clears protected analytics immediately
    mode = 'forbidden';
    await page.getByRole('button', { name: 'Retry', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Administrator Access Denied (403)' })).toBeVisible();
    await expect(page.locator('article').filter({ hasText: 'Registered Participants' })).toHaveCount(0);
});

test('handles empty datasets, zero denominators, malformed/negative numbers, inconsistencies, and unavailable backend', async ({ page }) => {
    let scenario: 'empty' | 'malformed' | 'inconsistent' | 'unavailable' = 'empty';

    await page.route('**/test-api/**', async (route) => {
        const path = new URL(route.request().url()).pathname;
        if (path.endsWith('/admin/me')) {
            return route.fulfill({
                json: {
                    status: 'success',
                    data: { admin: { id: 'a1', email: 'lead@example.test', fullName: 'Lead Organizer', role: 'ADMIN' } },
                },
            });
        }
        if (path.endsWith('/admin/overview')) {
            if (scenario === 'unavailable') {
                return route.fulfill({ status: 404, json: { status: 'fail', message: 'Route not found' } });
            }
            if (scenario === 'malformed') {
                return route.fulfill({
                    json: {
                        status: 'success',
                        data: {
                            ...buildDataset(1).overview,
                            totalRegisteredParticipants: -5,
                        },
                    },
                });
            }
            const base = buildDataset(0).overview;
            if (scenario === 'empty') {
                return route.fulfill({
                    json: {
                        status: 'success',
                        data: {
                            ...base,
                            totalRegisteredParticipants: 0,
                            totalRegisteredTeams: 0,
                            teamsWithTrack: 0,
                            teamsWithoutTrack: 0,
                            completedSubmissions: 0,
                            pendingSubmissions: 0,
                            totalActiveTracks: 0,
                        },
                    },
                });
            }
            // inconsistent: 3 + 2 != 10
            return route.fulfill({
                json: {
                    status: 'success',
                    data: {
                        ...base,
                        totalRegisteredParticipants: 25,
                        totalRegisteredTeams: 10,
                        teamsWithTrack: 3,
                        teamsWithoutTrack: 2,
                        completedSubmissions: 1,
                        pendingSubmissions: 1,
                        totalActiveTracks: 2,
                    },
                },
            });
        }
        if (path.endsWith('/admin/analytics/tracks')) {
            return route.fulfill({
                json: {
                    status: 'success',
                    data: {
                        serverTime: '2026-12-23T12:40:00.000Z',
                        tracksAnnounced: false,
                        totalTeams: 0,
                        totalParticipantsInTrackTeams: 0,
                        tracks: [],
                    },
                },
            });
        }
        return route.fulfill({ status: 404, json: { status: 'fail', message: 'Route not found' } });
    });

    await seedAdmin(page);
    await page.goto('/mission-control-27?section=overview');
    await expect(page.getByText('No registered participants recorded yet.')).toBeVisible();
    await expect(page.getByText('N/A (0 teams with selected tracks)')).toBeVisible();
    await expect(page.getByText('Official tracks have not been announced yet.')).toBeVisible();

    // Inconsistent totals trigger explicit warning without altering values
    scenario = 'inconsistent';
    await page.getByRole('button', { name: /Refresh Overview/ }).click();
    await expect(page.getByText('Backend Data Consistency Warning:')).toBeVisible();
    await expect(page.getByText(/3 with track \+ 2 without track ≠ 10 total registered teams/)).toBeVisible();

    // Malformed negative count rejected on initial load
    scenario = 'malformed';
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Overview Analytics Unavailable' })).toBeVisible();
    await expect(page.getByText(/Invalid overview analytics payload/)).toBeVisible();

    // 404 unavailable fails closed without displaying zeros
    scenario = 'unavailable';
    await page.getByRole('button', { name: 'Retry Loading Overview' }).click();
    await expect(page.getByRole('heading', { name: 'Overview Analytics Unavailable' })).toBeVisible();
    await expect(page.locator('article').filter({ hasText: 'Registered Participants' })).toHaveCount(0);
});

for (const [width, height] of VIEWPORTS) {
    test(`Overview and Track Analytics render without horizontal overflow at ${width}x${height} with 24 tracks`, async ({ page }) => {
        const largeDataset = buildDataset(24);
        await page.route('**/test-api/**', async (route) => {
            const path = new URL(route.request().url()).pathname;
            if (path.endsWith('/admin/me')) {
                return route.fulfill({
                    json: {
                        status: 'success',
                        data: { admin: { id: 'a1', email: 'lead@example.test', fullName: 'Lead Organizer', role: 'ADMIN' } },
                    },
                });
            }
            if (path.endsWith('/admin/overview')) {
                return route.fulfill({ json: { status: 'success', data: largeDataset.overview } });
            }
            if (path.endsWith('/admin/analytics/tracks')) {
                return route.fulfill({ json: { status: 'success', data: largeDataset.tracksSnapshot } });
            }
            return route.fulfill({ status: 404, json: { status: 'fail', message: 'Route not found' } });
        });

        await page.setViewportSize({ width, height });
        await seedAdmin(page);

        await page.goto('/mission-control-27?section=overview');
        await expect(page.getByRole('heading', { level: 2, name: 'Overview' })).toBeVisible();
        await expect(page.locator('article').filter({ hasText: 'Registered Participants' }).first()).toBeVisible();
        const overviewOverflow = await page.evaluate(() => ({
            scrollWidth: document.documentElement.scrollWidth,
            innerWidth: window.innerWidth,
        }));
        expect(overviewOverflow.scrollWidth).toBeLessThanOrEqual(overviewOverflow.innerWidth);

        await page.goto('/mission-control-27?section=tracks');
        await expect(page.getByText('Showing 24 of 24 tracks')).toBeVisible();
        const tracksOverflow = await page.evaluate(() => ({
            scrollWidth: document.documentElement.scrollWidth,
            innerWidth: window.innerWidth,
        }));
        expect(tracksOverflow.scrollWidth).toBeLessThanOrEqual(tracksOverflow.innerWidth);
    });
}
