import { expect, test, type Page } from '@playwright/test';

const leader = { id: 'u1', fullName: 'Aarav Patel', email: 'aarav@example.org' };
const member = { id: 'u2', fullName: 'Diya Shah', email: 'diya@example.org' };
const team = {
    id: 't1', name: 'Circuit Crew', teamCode: '1042', status: 'OPEN',
    leaderId: 'u1', members: [leader, member],
};
const pendingInvite = { id: 'outgoing', email: 'pending@example.org', status: 'PENDING' };
const incomingInvite = {
    id: 'incoming', status: 'PENDING', teamId: { id: 't1', name: team.name },
    invitedBy: leader,
};

async function seedPage(page: Page, state: 'leader' | 'solo' | 'pending') {
    await page.addInitScript(() => localStorage.setItem('hackamined_2_0_token', 'dialog-test-session'));
    const writes: string[] = [];
    await page.route('**/test-api/**', route => {
        const req = route.request();
        const path = new URL(req.url()).pathname.split('/test-api')[1];
        const success = (data: object) => route.fulfill({ json: { status: 'success', data } });
        if (req.method() !== 'GET') {
            writes.push(path);
            if (path === '/team/delete') {
                return route.fulfill({ status: 503, json: { message: 'Team changes are temporarily unavailable.' } });
            }
            if (path === '/register/individual') {
                return route.fulfill({ status: 422, json: { message: 'The registration could not be saved.' } });
            }
            return success({});
        }

        if (path === '/event') return route.fulfill({ json: { registrationsOpen: true, teamsOpen: true } });
        if (path === '/user/me') {
            return success({ user: { ...leader, college: 'Nirma University', graduationYear: 2027,
                teamId: state === 'leader' ? team.id : null, isTeamLeader: state === 'leader',
                registrationStatus: state === 'pending' ? 'PENDING' : 'REGISTERED' } });
        }
        if (path === '/team/t1') return success({ team, invitations: [pendingInvite] });
        if (path === '/invitations') return success({
            invitations: writes.includes('/invitations/incoming/reject') ? [] : [incomingInvite],
        });
        return route.fulfill({ status: 404, json: { status: 'fail', code: 'SUBMISSIONS_DISABLED' } });
    });
    return writes;
}

test('dashboard confirmations support cancel, focus restoration, and inline delete failure', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const writes = await seedPage(page, 'leader');
    await page.goto('/dashboard', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: /Team Dashboard/ }).click();

    const deleteButton = page.getByRole('button', { name: 'Delete Team', exact: true });
    await deleteButton.click();
    const deletion = page.getByRole('dialog', { name: 'Delete team?' });
    await expect(deletion.getByRole('button', { name: 'Go back' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(deletion).toBeHidden();
    await expect(deleteButton).toBeFocused();
    expect(writes).toEqual([]);

    await deleteButton.click();
    await deletion.getByRole('button', { name: 'Delete team' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Failed to delete the team.' })).toBeVisible();
    expect(writes).toEqual(['/team/delete']);

    await page.getByRole('button', { name: 'Remove', exact: true }).first().click();
    const removal = page.getByRole('dialog', { name: 'Remove team member?' });
    await expect(removal).toContainText('Diya Shah');
    await removal.getByRole('button', { name: 'Remove member' }).click();
    await expect.poll(() => writes.length).toBe(2);

    await page.getByRole('button', { name: 'Remove', exact: true }).last().click();
    const cancellation = page.getByRole('dialog', { name: 'Cancel pending invitation?' });
    await expect(cancellation).toContainText('pending@example.org');
    await cancellation.getByRole('button', { name: 'Cancel invitation' }).click();
    await expect.poll(() => writes).toEqual(['/team/delete', '/team/remove-member', '/invitations/outgoing']);
});

test('direct Team Management and Join Team use the same themed confirmations', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    const writes = await seedPage(page, 'leader');
    await page.goto('/team/t1', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Remove', exact: true }).click();
    const removal = page.getByRole('dialog', { name: 'Remove team member?' });
    await expect(removal).toBeInViewport();
    await removal.getByRole('button', { name: 'Go back' }).click();
    await expect(removal).toBeHidden();
    expect(writes).toEqual([]);

    await page.unroute('**/test-api/**');
    const soloWrites = await seedPage(page, 'solo');
    await page.goto('/dashboard', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: /Team Dashboard/ }).click();
    await page.getByRole('button', { name: 'Join Team' }).click();
    await page.getByRole('button', { name: /^reject$/i }).click();
    const rejection = page.getByRole('dialog', { name: 'Reject invitation?' });
    await expect(rejection).toContainText(team.name);
    await rejection.getByRole('button', { name: 'Reject invitation' }).click();
    await expect(rejection).toBeHidden();
    await expect.poll(() => soloWrites).toEqual(['/invitations/incoming/reject']);
});

test('registration shows boxed field errors and an inline server error without losing values', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    const writes = await seedPage(page, 'pending');
    await page.goto('/register', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Next →', exact: true }).click();
    await expect(page.locator('#fullName')).toBeFocused();
    const error = page.locator('#fullName-error');
    await expect(error).toHaveText('Full name is required');
    await expect(error).toHaveCSS('border-inline-start-width', '3px');

    const fill = async (values: Record<string, string>) => {
        for (const [id, value] of Object.entries(values)) await page.locator('#' + id).fill(value);
    };
    await fill({ fullName: '1234', phoneNumber: '09265732458' });
    await page.getByRole('button', { name: 'YES', exact: true }).click();
    await page.getByRole('button', { name: 'Next →', exact: true }).click();
    await expect(error).toContainText('Use letters');
    await fill({ fullName: 'A. O’Neil-Patel' });
    await page.getByRole('button', { name: 'Next →', exact: true }).click();
    await fill({ college: '234', degree: '343', branch: '453', graduationYear: '2030' });
    await page.getByRole('button', { name: 'Next →', exact: true }).click();
    for (const field of ['college', 'degree', 'branch']) {
        await expect(page.locator('#' + field + '-error')).toContainText('no numbers');
    }
    await fill({ college: 'Institute 2', degree: 'B.Tech', branch: 'CSE' });
    await page.getByRole('button', { name: 'Next →', exact: true }).click();
    await expect(page.locator('#college-error')).toContainText('no numbers');
    await fill({ college: 'Institute of Science & Technology' });
    await page.getByRole('button', { name: 'Next →', exact: true }).click();
    await fill({ city: '34', state: '345', country: 'India2' });
    await page.getByRole('button', { name: 'Next →', exact: true }).click();
    for (const field of ['city', 'state', 'country']) {
        await expect(page.locator('#' + field + '-error')).toContainText('no numbers');
    }
    await fill({ city: 'અમદાવાદ', state: 'ગુજરાત', country: 'India' });
    await page.getByRole('button', { name: 'Next →', exact: true }).click();
    await fill({ githubUrl: 'https://github.com/example' });
    await page.getByRole('button', { name: 'Complete Registration' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Registration couldn’t be completed' })).toContainText('The registration could not be saved.');
    await expect(page.locator('#githubUrl')).toHaveValue('https://github.com/example');
    expect(writes).toEqual(['/register/individual']);
});
