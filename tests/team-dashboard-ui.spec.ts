import { expect, test, type Page } from '@playwright/test';

const TOKEN_KEY = 'hackamined_2_0_token';

const VIEWPORTS: ReadonlyArray<[number, number]> = [
    [320, 568],
    [360, 800],
    [390, 844],
    [430, 932],
    [768, 1024],
    [1024, 768],
    [1366, 768],
    [1920, 1080],
];

const LONG_EMAIL_LEADER = 'lead.organizer.very.long.email.address+team1@department.engineering.nirmauni.ac.in';
const LONG_EMAIL_MEMBER = 'participant.extraordinarily.long.address.2027@computer.science.institute.edu.in';
const LONG_EMAIL_PENDING = 'pending.invited.teammate.with.long.email@university.department.example.org';
const LONG_TEAM_NAME = 'HyperNovaQuantumCoders20'; // 24 chars (near 25-char limit)

function makeMembers(count: number) {
    const base = [
        { id: 'u1', _id: 'u1', fullName: 'Aarav Patel', email: LONG_EMAIL_LEADER },
        { id: 'u2', _id: 'u2', fullName: 'Diya Shah', email: LONG_EMAIL_MEMBER },
        { id: 'u3', _id: 'u3', fullName: 'Kabir Mehta', email: 'kabir.mehta@example.edu' },
        { id: 'u4', _id: 'u4', fullName: 'Riya Verma', email: 'riya.verma@example.edu' },
        { id: 'u5', _id: 'u5', fullName: 'Dev Joshi', email: 'dev.joshi@example.edu' },
    ];
    return base.slice(0, count);
}

async function seedToken(page: Page, token = 'synthetic-registered-token') {
    await page.goto('/contact');
    await page.evaluate(([k, v]) => localStorage.setItem(k, v), [TOKEN_KEY, token]);
}

test('Team Dashboard displays unified legacy Gaegu typography, action separation, and permission boundaries', async ({ page }) => {
    let isLeader = true;
    let memberCount = 1;
    let invites = [
        { id: 'inv-1', _id: 'inv-1', email: LONG_EMAIL_PENDING, status: 'PENDING' },
    ];

    await page.route('**/test-api/**', async (route) => {
        const path = new URL(route.request().url()).pathname;
        if (path.endsWith('/event')) {
            return route.fulfill({ json: { registrationsOpen: true, teamsOpen: true } });
        }
        if (path.endsWith('/user/me')) {
            return route.fulfill({
                json: {
                    status: 'success',
                    data: {
                        user: {
                            id: isLeader ? 'u1' : 'u2',
                            fullName: isLeader ? 'Aarav Patel' : 'Diya Shah',
                            email: isLeader ? LONG_EMAIL_LEADER : LONG_EMAIL_MEMBER,
                            college: 'Nirma University',
                            graduationYear: 2027,
                            teamId: { id: 't1', _id: 't1', name: LONG_TEAM_NAME, teamCode: '9104', status: 'OPEN' },
                            isTeamLeader: isLeader,
                            registrationStatus: 'REGISTERED',
                        },
                    },
                },
            });
        }
        if (path.endsWith('/team/t1')) {
            return route.fulfill({
                json: {
                    status: 'success',
                    data: {
                        team: {
                            id: 't1',
                            _id: 't1',
                            name: LONG_TEAM_NAME,
                            teamCode: '9104',
                            leaderId: 'u1',
                            status: 'OPEN',
                            members: makeMembers(memberCount),
                        },
                        invitations: invites,
                    },
                },
            });
        }
        return route.fulfill({ status: 404, json: { status: 'fail', message: 'Disabled' } });
    });

    await seedToken(page);
    await page.goto('/dashboard');
    await page.getByRole('button', { name: /Team Dashboard/ }).click();
    await expect(page.getByRole('heading', { name: 'Team Dashboard' })).toBeVisible();

    // Check typography consistency (unified legacy Gaegu font on emails/badges)
    const fontAudit = await page.evaluate(() => {
        const findByModuleClass = (name: string) => {
            const pattern = new RegExp(`(?:_|__)${name}(?:__|$|\\s)`);
            return Array.from(document.querySelectorAll('[class]')).find((el) =>
                typeof el.className === 'string' && pattern.test(el.className)
            ) ?? null;
        };
        const h1 = document.querySelector('h1');
        const emailEl = findByModuleClass('email');
        const badgeEl = findByModuleClass('pendingBadge');
        return {
            h1Size: h1 ? getComputedStyle(h1).fontSize : null,
            emailFont: emailEl ? getComputedStyle(emailEl).fontFamily.toLowerCase() : null,
            emailSize: emailEl ? getComputedStyle(emailEl).fontSize : null,
            badgeFont: badgeEl ? getComputedStyle(badgeEl).fontFamily.toLowerCase() : null,
        };
    });
    expect(fontAudit.h1Size).toBe('32px');
    expect(fontAudit.emailSize).toBe('17.2px');
    expect(fontAudit.emailFont).not.toContain('monospace');
    expect(fontAudit.badgeFont).toContain('gaegu');

    // Leader sees Invite Member, Delete Team, Pending badge & Remove invitation
    await expect(page.getByRole('button', { name: 'Invite Member' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Delete Team' })).toBeVisible();
    await expect(page.getByText('Pending', { exact: true })).toBeVisible();

    // Invite Member form opens cleanly with accessible labels & validation
    await page.getByRole('button', { name: 'Invite Member' }).click();
    await expect(page.getByRole('heading', { name: 'Invite Team Member' })).toBeVisible();
    await page.getByRole('button', { name: 'Cancel' }).click();

    // The standalone team route should open at its heading, not jump to the inline invite form.
    const viewport = page.viewportSize();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/team/t1');
    await expect(page.getByRole('heading', { name: 'Team Management' })).toBeInViewport();
    await expect(page.getByRole('heading', { name: 'Invite Team Member' })).toHaveCount(1);
    await expect(page.getByLabel('Email Address')).not.toBeFocused();
    const header = await page.getByRole('banner').boundingBox();
    const back = await page.getByRole('button', { name: /Back to Dashboard/ }).boundingBox();
    expect(header).not.toBeNull();
    expect(back).not.toBeNull();
    expect(back!.y).toBeGreaterThanOrEqual(header!.y + header!.height);
    if (viewport) await page.setViewportSize(viewport);

    // Switch to 5-member roster + non-leader permission check
    memberCount = 5;
    invites = [];
    isLeader = false;
    await page.goto('/dashboard');
    await page.getByRole('button', { name: /Team Dashboard/ }).click();
    await expect(page.getByText('5 / 5')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Delete Team' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Invite Member' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Remove' })).toHaveCount(0);
});

test('Empty state supports Create Team and Join Team interfaces cleanly with validation', async ({ page }) => {
    await page.route('**/test-api/**', async (route) => {
        const path = new URL(route.request().url()).pathname;
        if (path.endsWith('/event')) {
            return route.fulfill({ json: { registrationsOpen: true, teamsOpen: true } });
        }
        if (path.endsWith('/user/me')) {
            return route.fulfill({
                json: {
                    status: 'success',
                    data: {
                        user: {
                            id: 'u1',
                            fullName: 'Solo Student',
                            email: 'solo@example.edu',
                            college: 'Nirma University',
                            graduationYear: 2027,
                            isTeamLeader: false,
                            registrationStatus: 'REGISTERED',
                        },
                    },
                },
            });
        }
        if (path.endsWith('/invitations')) {
            return route.fulfill({
                json: {
                    status: 'success',
                    data: {
                        invitations: [
                            {
                                id: 'inv-join-1',
                                email: 'solo@example.edu',
                                status: 'PENDING',
                                teamId: { id: 't9', name: LONG_TEAM_NAME },
                                invitedBy: { id: 'u9', fullName: 'Aarav Organizing Leader' },
                            },
                        ],
                    },
                },
            });
        }
        return route.fulfill({ status: 404, json: { status: 'fail', message: 'Disabled' } });
    });

    await seedToken(page);
    await page.goto('/dashboard');
    await page.getByRole('button', { name: /Team Dashboard/ }).click();

    await expect(page.getByRole('heading', { name: 'Create Team' })).toBeVisible();
    await page.getByLabel(/Team Name/).fill('ab');
    await page.locator('form').getByRole('button', { name: 'Create Team' }).click();
    await expect(page.locator('main').getByRole('alert')).toContainText('at least 3 characters');

    await page.getByRole('button', { name: 'Join Team' }).click();
    await expect(page.getByRole('heading', { name: 'Join Team' })).toBeVisible();
    await expect(page.getByText(LONG_TEAM_NAME)).toBeVisible();
    await expect(page.getByRole('button', { name: 'ACCEPT' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'REJECT' })).toBeVisible();

    for (const width of [320, 390, 481]) {
        await page.setViewportSize({ width, height: 844 });
        const accept = await page.getByRole('button', { name: 'ACCEPT' }).boundingBox();
        const reject = await page.getByRole('button', { name: 'REJECT' }).boundingBox();
        expect(accept).not.toBeNull();
        expect(reject).not.toBeNull();
        expect(accept!.y).toBeCloseTo(reject!.y, 0);
        expect(accept!.width).toBeCloseTo(reject!.width, 0);
        expect(accept!.height).toBeGreaterThanOrEqual(44);
        expect(reject!.x + reject!.width).toBeLessThanOrEqual(width);
    }
});

for (const [width, height] of VIEWPORTS) {
    test(`Team Dashboard cards, badges, controls, and header have no overflow or navbar overlap at ${width}x${height}`, async ({ page }) => {
        await page.route('**/test-api/**', async (route) => {
            const path = new URL(route.request().url()).pathname;
            if (path.endsWith('/event')) {
                return route.fulfill({ json: { registrationsOpen: true, teamsOpen: true } });
            }
            if (path.endsWith('/user/me')) {
                return route.fulfill({
                    json: {
                        status: 'success',
                        data: {
                            user: {
                                id: 'u1',
                                fullName: 'Aarav Patel',
                                email: LONG_EMAIL_LEADER,
                                college: 'Nirma University',
                                graduationYear: 2027,
                                teamId: { id: 't1', _id: 't1', name: LONG_TEAM_NAME, teamCode: '9104', status: 'OPEN' },
                                isTeamLeader: true,
                                registrationStatus: 'REGISTERED',
                            },
                        },
                    },
                });
            }
            if (path.endsWith('/team/t1')) {
                return route.fulfill({
                    json: {
                        status: 'success',
                        data: {
                            team: {
                                id: 't1',
                                _id: 't1',
                                name: LONG_TEAM_NAME,
                                teamCode: '9104',
                                leaderId: 'u1',
                                status: 'OPEN',
                                members: makeMembers(2),
                            },
                            invitations: [
                                { id: 'inv-1', _id: 'inv-1', email: LONG_EMAIL_PENDING, status: 'PENDING' },
                            ],
                        },
                    },
                });
            }
            return route.fulfill({ status: 404, json: { status: 'fail', message: 'Disabled' } });
        });

        await page.setViewportSize({ width, height });
        await seedToken(page);
        await page.goto('/dashboard');
        await page.getByRole('button', { name: /Team Dashboard/ }).click();
        await expect(page.getByRole('heading', { name: 'Team Dashboard' })).toBeVisible();

        const metrics = await page.evaluate((vw) => {
            const matchModuleClass = (names: string[]) => {
                const pattern = new RegExp(`(?:_|__)(?:${names.join('|')})(?:__|$|\\s)`);
                return (el: Element) => typeof el.className === 'string' && pattern.test(el.className);
            };
            const header = document.querySelector('header')?.getBoundingClientRect();
            const isPanel = matchModuleClass(['tempMainPanel']);
            const isMemberCard = matchModuleClass(['memberCard']);
            const isCardAction = matchModuleClass(['leaderBadge', 'pendingBadge', 'removeButton']);
            const panel = Array.from(document.querySelectorAll('[class]')).find(isPanel)?.getBoundingClientRect();
            const cards = Array.from(document.querySelectorAll('[class]')).filter(isMemberCard);
            const cardsContainActions =
                cards.length > 0 &&
                cards.every((card) => {
                    const cBox = card.getBoundingClientRect();
                    const actions = Array.from(card.querySelectorAll('[class]')).filter(isCardAction);
                    return actions.every((el) => {
                        const b = el.getBoundingClientRect();
                        return b.left >= cBox.left - 1 && b.right <= cBox.right + 1 && b.bottom <= cBox.bottom + 1;
                    });
                });

            const headerControls =
                vw > 768
                    ? Array.from(document.querySelectorAll('header a, header button'))
                    : Array.from(document.querySelectorAll('header > div > a, header > div > button'));
            const navLinksFit = headerControls.every((el) => {
                const b = el.getBoundingClientRect();
                if (b.width === 0 && b.height === 0) return true;
                return b.left >= 0 && b.right <= window.innerWidth + 1;
            });

            return {
                scrollWidth: document.documentElement.scrollWidth,
                innerWidth: window.innerWidth,
                headerBottom: header ? Math.round(header.bottom) : 0,
                panelTop: panel ? Math.round(panel.top) : 0,
                cardsContainActions,
                navLinksFit,
            };
        }, width);

        expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.innerWidth);
        expect(metrics.panelTop).toBeGreaterThanOrEqual(metrics.headerBottom - 1);
        expect(metrics.cardsContainActions).toBe(true);
        expect(metrics.navLinksFit).toBe(true);

        if (width <= 640) {
            const removeBtnBox = await page.getByRole('button', { name: 'Remove' }).first().boundingBox();
            expect(removeBtnBox?.height ?? 0).toBeGreaterThanOrEqual(44);
        }
    });
}
