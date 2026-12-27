import { expect, test, type Page } from '@playwright/test';

const block = 'Outside the scheduled selection and submission windows.';
const overview = {
    faculty: 'faculty@example.org',
    registrations: 0,
    teams: [],
    tracks: [],
    controls: {
        registration: true,
        trackSelection: true,
        finalSubmissions: false,
        submissions: true,
        revision: 0,
        submissionBlock: block,
        selectionBlock: block,
        finalBlock: block,
    },
};

async function signIn(page: Page) {
    await page.route('**/test-api/admin/login', route =>
        route.fulfill({ json: { token: 'local-test-token' } })
    );
    await page.goto('/2027Panel');
    await page.getByLabel('Email address').fill(overview.faculty);
    await page.getByLabel('Password', { exact: true }).fill('synthetic-password');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('switch', { name: 'Track selection' })).toBeVisible();
    await expect(page.getByRole('switch', { name: 'Final submissions' })).toBeVisible();
    await expect(page.getByRole('switch', { name: 'Registration' })).toHaveCount(0);
}

test('faculty can close track selection while submissions are outside the scheduled window', async ({ page }) => {
    const controls = { ...overview.controls };
    await page.route('**/test-api/admin/dashboard', route =>
        route.fulfill({ json: { ...overview, controls } })
    );
    await page.route('**/test-api/admin/controls', async route => {
        expect(route.request().method()).toBe('PATCH');
        expect(route.request().postDataJSON()).toEqual({ field: 'trackSelection', open: false, revision: 0 });
        controls.trackSelection = false;
        controls.submissions = false;
        controls.revision = 1;
        await route.fulfill({ status: 204 });
    });

    await signIn(page);
    const trackSelection = page.getByRole('switch', { name: 'Track selection' });
    await expect(page.getByText(block).filter({ visible: true })).toBeVisible();
    await expect(trackSelection).toBeChecked();
    await expect(trackSelection).toContainText('Blocked');
    await expect(trackSelection).toHaveAccessibleDescription(block);
    await expect(trackSelection).toHaveAttribute('data-blocked', 'true');
    await trackSelection.click();
    const confirmation = page.getByRole('dialog', { name: 'Close track selection?' });
    await expect(confirmation.getByRole('button', { name: 'Go back' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(confirmation).toBeHidden();
    await expect(trackSelection).toBeFocused();
    await expect(trackSelection).toBeChecked();
    await trackSelection.click();
    await confirmation.getByRole('button', { name: 'Close track selection' }).click();
    await expect(trackSelection).not.toBeChecked();
    await expect(trackSelection).toBeDisabled();
});

test('transient failures retain the dashboard but disabling faculty access clears it', async ({ page }) => {
    let status = 200;
    await page.route('**/test-api/admin/dashboard', route =>
        route.fulfill(status === 200 ? { json: overview } : { status })
    );

    await signIn(page);
    status = 503;
    const refresh = page.getByRole('button', { name: 'Refresh' });
    await refresh.click();
    await expect(page.getByRole('alert').filter({ hasText: 'Faculty access or the event database is unavailable.' })).toBeVisible();
    await expect(page.getByRole('switch', { name: 'Track selection' })).toBeVisible();

    status = 404;
    await refresh.click();
    await expect(page.getByRole('alert').filter({ hasText: 'Faculty access is currently unavailable.' })).toBeVisible();
    await expect(page.getByRole('switch', { name: 'Track selection' })).toHaveCount(0);
    await expect(page.getByText(overview.faculty)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
});

test('faculty can prepare unprepared tracks from the dashboard', async ({ page }) => {
    let prepared = false;
    await page.route('**/test-api/admin/dashboard', route =>
        route.fulfill({ json: {
            ...overview,
            tracks: [{ id: 'T01', name: 'Track-1' }, { id: 'T02', name: 'Track-2' }],
            controls: {
                registration: true,
                trackSelection: false,
                finalSubmissions: false,
                submissions: false,
                revision: 0,
                submissionBlock: prepared ? null : 'No tracks have been prepared.',
                selectionBlock: prepared ? null : 'No tracks have been prepared.',
                finalBlock: prepared ? null : 'No tracks have been prepared.',
                preparedTracks: prepared ? 2 : 0,
                configuredTracks: 2,
            },
        } })
    );
    await page.route('**/test-api/admin/tracks/prepare', async route => {
        expect(route.request().method()).toBe('POST');
        prepared = true;
        await route.fulfill({ json: { tracks: [{ id: 'T01', prepared: true }, { id: 'T02', prepared: true }] } });
    });

    await signIn(page);
    await expect(page.getByText('No tracks have been prepared.').filter({ visible: true })).toBeVisible();
    await expect(page.getByRole('switch', { name: 'Track selection' })).toBeDisabled();
    const prepareButton = page.getByRole('button', { name: 'Prepare tracks' });
    await prepareButton.click();
    const dialog = page.getByRole('dialog', { name: 'Prepare submission tracks?' });
    await dialog.getByRole('button', { name: 'Prepare tracks' }).click();
    await expect(page.getByText('Prepared 2 tracks. You can now open Track selection or Final submissions.')).toBeVisible();
    await expect(prepareButton).toHaveCount(0);
    await expect(page.getByRole('switch', { name: 'Track selection' })).toBeEnabled();
    await expect(page.getByRole('switch', { name: 'Final submissions' })).toBeEnabled();
});
