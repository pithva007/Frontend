'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
    ADMIN_LOGIN_PATH,
    classifyAdminError,
    verifyAdminSession,
    type ClassifiedAdminError,
} from '@/lib/api/admin';
import { parseMissionControlSection } from '@/lib/config/adminApi';
import { ensureCurrentSession, getToken, removeToken } from '@/lib/auth/token';
import { useAuthStore } from '@/lib/stores/authStore';
import { MISSION_CONTROL_BASE_PATH } from '@/lib/utils/routes';
import type { AdminProfile, MissionControlSectionId } from '@/types/admin';
import ActivityLogsSection from './ActivityLogsSection';
import AdminShell from './AdminShell';
import FormControlsSection from './FormControlsSection';
import OverviewSection from './OverviewSection';
import SheetsSyncSection from './SheetsSyncSection';
import TrackAnalyticsSection from './TrackAnalyticsSection';
import styles from '@/app/mission-control-27/mission-control.module.scss';

type GateState =
    | { status: 'loading' }
    | { status: 'authorized'; admin: AdminProfile }
    | { status: 'blocked'; error: ClassifiedAdminError };

export default function AdminDashboardGate() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const activeSection = parseMissionControlSection(searchParams.get('section'));
    const [gate, setGate] = useState<GateState>({ status: 'loading' });
    const [reverifyBusy, setReverifyBusy] = useState(false);

    useEffect(() => {
        const controller = new AbortController();
        const sessionToken = getToken();
        if (!sessionToken) {
            router.replace(ADMIN_LOGIN_PATH);
            return;
        }

        verifyAdminSession(controller.signal)
            .then((admin) => {
                if (controller.signal.aborted || !ensureCurrentSession(sessionToken)) return;
                setGate({ status: 'authorized', admin });
            })
            .catch((err) => {
                if (controller.signal.aborted || !ensureCurrentSession(sessionToken)) return;
                const classified = classifyAdminError(err);
                if (classified.kind === 'UNAUTHENTICATED') {
                    removeToken();
                    useAuthStore.setState({ user: null, isAuthenticated: false, isLoading: false });
                    router.replace(`${ADMIN_LOGIN_PATH}?reason=session-expired`);
                    return;
                }
                setGate({ status: 'blocked', error: classified });
            });

        return () => controller.abort();
    }, [router]);

    const handleReverify = async () => {
        const sessionToken = getToken();
        if (!sessionToken) {
            router.replace(ADMIN_LOGIN_PATH);
            return;
        }
        setReverifyBusy(true);
        try {
            const admin = await verifyAdminSession();
            if (!ensureCurrentSession(sessionToken)) return;
            setGate({ status: 'authorized', admin });
        } catch (err) {
            if (!ensureCurrentSession(sessionToken)) return;
            const classified = classifyAdminError(err);
            if (classified.kind === 'UNAUTHENTICATED') {
                removeToken();
                useAuthStore.setState({ user: null, isAuthenticated: false, isLoading: false });
                router.replace(`${ADMIN_LOGIN_PATH}?reason=session-expired`);
                return;
            }
            setGate({ status: 'blocked', error: classified });
        } finally {
            setReverifyBusy(false);
        }
    };

    const handleSelectSection = (section: MissionControlSectionId) => {
        router.replace(`${MISSION_CONTROL_BASE_PATH}?section=${section}`);
    };

    const handleLogout = () => {
        removeToken();
        useAuthStore.setState({ user: null, isAuthenticated: false, isLoading: false });
        router.replace(`${ADMIN_LOGIN_PATH}?reason=logged-out`);
    };

    const handleSwitchAccount = () => {
        removeToken();
        useAuthStore.setState({ user: null, isAuthenticated: false, isLoading: false });
        router.replace(`${ADMIN_LOGIN_PATH}?reason=switch-account`);
    };

    if (gate.status === 'loading') {
        return (
            <main className={styles.mcRoot} data-native-cursor>
                <div className={styles.contentArea} style={{ paddingTop: '2.5rem' }}>
                    <div className={styles.skeletonCard} role="status" aria-busy="true" aria-label="Verifying administrator session">
                        <div className={styles.skeletonBar} style={{ width: '42%', height: '24px' }} />
                        <div className={styles.skeletonBar} style={{ width: '75%' }} />
                        <div className={styles.skeletonBar} style={{ width: '60%' }} />
                    </div>
                </div>
            </main>
        );
    }

    if (gate.status === 'blocked') {
        const isForbidden = gate.error.kind === 'FORBIDDEN';
        return (
            <main className={styles.authPage} data-native-cursor>
                <section className={styles.authCard} role="alert" aria-labelledby="mc-gate-title">
                    <div className={styles.authBrand}>
                        <Image
                            src="/Hackamined Logo White.svg"
                            alt="HACKaMINeD Logo"
                            width={40}
                            height={40}
                            className={styles.brandLogo}
                        />
                        <div>
                            <h1>MISSION CONTROL</h1>
                            <p>HACKaMINeD 2.0 — 2027</p>
                        </div>
                    </div>

                    <h2 id="mc-gate-title" className={styles.authTitle}>
                        {isForbidden ? 'Administrator Access Denied (403)' : 'Administrator Verification Unavailable'}
                    </h2>

                    <div className={isForbidden ? styles.errorBanner : styles.warningBanner}>
                        {gate.error.message}
                    </div>

                    <p className={styles.authSubtitle}>
                        {isForbidden
                            ? 'Mission Control is restricted to backend-authorized event administrators. Participant accounts cannot access organizer controls.'
                            : 'Mission Control enforces fail-closed authorization and cannot render administrative views until the backend verifies permissions.'}
                    </p>

                    <div className={styles.authActions}>
                        {!isForbidden && (
                            <button
                                type="button"
                                className={styles.primaryBtn}
                                onClick={handleReverify}
                                disabled={reverifyBusy}
                            >
                                {reverifyBusy ? 'Retrying…' : 'Retry Verification'}
                            </button>
                        )}
                        <button
                            type="button"
                            className={isForbidden ? styles.primaryBtn : styles.secondaryBtn}
                            onClick={handleSwitchAccount}
                        >
                            Sign Out &amp; Switch Account
                        </button>
                    </div>

                    <div className={styles.authFooter}>
                        <span>Server-side verification required</span>
                        <Link href="/">← Return to public site</Link>
                    </div>
                </section>
            </main>
        );
    }

    return (
        <AdminShell
            admin={gate.admin}
            activeSection={activeSection}
            onSelectSection={handleSelectSection}
            onReverify={handleReverify}
            verifying={reverifyBusy}
            onLogout={handleLogout}
        >
            {activeSection === 'overview' ? (
                <OverviewSection
                    onAccessDenied={(error) => setGate({ status: 'blocked', error })}
                    onOpenControls={() => handleSelectSection('controls')}
                    onOpenTracks={() => handleSelectSection('tracks')}
                />
            ) : activeSection === 'controls' ? (
                <FormControlsSection
                    onAccessDenied={(error) => setGate({ status: 'blocked', error })}
                />
            ) : activeSection === 'tracks' ? (
                <TrackAnalyticsSection
                    onAccessDenied={(error) => setGate({ status: 'blocked', error })}
                />
            ) : activeSection === 'sheets' ? (
                <SheetsSyncSection
                    onAccessDenied={(error) => setGate({ status: 'blocked', error })}
                />
            ) : (
                <ActivityLogsSection
                    onAccessDenied={(error) => setGate({ status: 'blocked', error })}
                />
            )}
        </AdminShell>
    );
}
