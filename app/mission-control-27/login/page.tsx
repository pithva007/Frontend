'use client';

import Image from 'next/image';
import Link from 'next/link';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import GoogleSignIn from '@/components/auth/GoogleSignIn';
import { loginWithGoogle } from '@/lib/api/auth';
import {
    classifyAdminError,
    verifyAdminSession,
    verifyTokenAsAdmin,
    type ClassifiedAdminError,
} from '@/lib/api/admin';
import { ensureCurrentSession, getToken, removeToken } from '@/lib/auth/token';
import { useAuthStore } from '@/lib/stores/authStore';
import { MISSION_CONTROL_BASE_PATH } from '@/lib/utils/routes';
import styles from '@/app/mission-control-27/mission-control.module.scss';

function ReasonBanner() {
    const searchParams = useSearchParams();
    const reason = searchParams.get('reason');
    if (reason === 'session-expired') {
        return (
            <div role="status" className={styles.warningBanner}>
                Your administrator session expired. Sign in with an authorized Google account to continue.
            </div>
        );
    }
    if (reason === 'logged-out') {
        return (
            <div role="status" className={styles.infoBanner}>
                You have been signed out of Mission Control.
            </div>
        );
    }
    if (reason === 'switch-account') {
        return (
            <div role="status" className={styles.infoBanner}>
                Previous session cleared. Sign in with an authorized administrator Google account.
            </div>
        );
    }
    return null;
}

export default function MissionControlLoginPage() {
    const router = useRouter();
    const { login } = useAuthStore();
    const [checkingExisting, setCheckingExisting] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const [hasExistingToken, setHasExistingToken] = useState(false);
    const [authError, setAuthError] = useState<ClassifiedAdminError | null>(null);

    const checkExistingSession = useCallback(
        async (signal?: AbortSignal) => {
            const sessionToken = getToken();
            if (!sessionToken) {
                setHasExistingToken(false);
                setCheckingExisting(false);
                return;
            }

            setHasExistingToken(true);
            setCheckingExisting(true);
            try {
                await verifyAdminSession(signal);
                if (!ensureCurrentSession(sessionToken)) return;
                router.replace(MISSION_CONTROL_BASE_PATH);
            } catch (err) {
                if (signal?.aborted) return;
                if (!ensureCurrentSession(sessionToken)) return;
                const classified = classifyAdminError(err);
                if (classified.kind === 'UNAUTHENTICATED') {
                    removeToken();
                    useAuthStore.setState({ user: null, isAuthenticated: false, isLoading: false });
                    setHasExistingToken(false);
                }
                setAuthError(classified);
            } finally {
                if (!signal?.aborted) {
                    setCheckingExisting(false);
                }
            }
        },
        [router]
    );

    useEffect(() => {
        const controller = new AbortController();
        void checkExistingSession(controller.signal);
        return () => controller.abort();
    }, [checkExistingSession]);

    const handleGoogleSuccess = async (credential: string) => {
        const previousToken = getToken();
        setSubmitting(true);
        setAuthError(null);

        try {
            const authResponse = await loginWithGoogle(credential);
            if (!ensureCurrentSession(previousToken)) return;

            const issuedToken = authResponse.data.token;
            await verifyTokenAsAdmin(issuedToken);
            if (!ensureCurrentSession(previousToken)) return;

            login(issuedToken, authResponse.data.user);
            setHasExistingToken(true);
            router.replace(MISSION_CONTROL_BASE_PATH);
        } catch (err) {
            if (!ensureCurrentSession(previousToken)) return;
            setAuthError(classifyAdminError(err));
        } finally {
            setSubmitting(false);
        }
    };

    const handleClearSession = () => {
        removeToken();
        useAuthStore.setState({ user: null, isAuthenticated: false, isLoading: false });
        setHasExistingToken(false);
        setAuthError(null);
    };

    return (
        <main className={styles.authPage} data-native-cursor>
            <section className={styles.authCard} aria-labelledby="mc-login-title">
                <div className={styles.authBrand}>
                    <Image
                        src="/Hackamined Logo White.svg"
                        alt="HACKaMINeD Logo"
                        width={42}
                        height={42}
                        className={styles.brandLogo}
                    />
                    <div>
                        <h1>MISSION CONTROL</h1>
                        <p>HACKaMINeD 2.0 — 2027</p>
                    </div>
                </div>

                <div>
                    <h2 id="mc-login-title" className={styles.authTitle}>
                        Administrator Sign-In
                    </h2>
                    <p className={styles.authSubtitle}>
                        Sign in with an authorized organizer Google account. Permissions are verified
                        server-side before dashboard access is granted.
                    </p>
                </div>

                <Suspense fallback={null}>
                    <ReasonBanner />
                </Suspense>

                {authError && (
                    <div
                        role="alert"
                        className={
                            authError.kind === 'FORBIDDEN' || authError.kind === 'ERROR'
                                ? styles.errorBanner
                                : styles.warningBanner
                        }
                    >
                        {authError.message}
                    </div>
                )}

                {checkingExisting ? (
                    <div className={styles.skeletonCard} role="status" aria-busy="true" aria-label="Checking existing session">
                        <div className={styles.skeletonBar} style={{ width: '55%' }} />
                        <div className={styles.skeletonBar} style={{ width: '80%' }} />
                    </div>
                ) : (
                    <div className={styles.signInBox}>
                        <GoogleSignIn onGoogleSuccess={handleGoogleSuccess} />
                        {submitting && (
                            <p role="status" className={styles.authSubtitle}>
                                Verifying administrator permissions…
                            </p>
                        )}
                    </div>
                )}

                {hasExistingToken && !checkingExisting && (
                    <div className={styles.authActions}>
                        {authError?.kind === 'UNAVAILABLE' && (
                            <button
                                type="button"
                                className={styles.secondaryBtn}
                                onClick={() => void checkExistingSession()}
                            >
                                Retry Verification
                            </button>
                        )}
                        <button
                            type="button"
                            className={styles.dangerBtn}
                            onClick={handleClearSession}
                        >
                            Clear Existing Session
                        </button>
                    </div>
                )}

                <div className={styles.authFooter}>
                    <span>Protected console · Fail-closed access</span>
                    <Link href="/">← Back to public site</Link>
                </div>
            </section>
        </main>
    );
}
