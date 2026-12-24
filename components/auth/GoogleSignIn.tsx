"use client";

import { GoogleOAuthProvider, GoogleLogin, CredentialResponse } from '@react-oauth/google';
import { useEffect, useState } from 'react';
import styles from './GoogleSignIn.module.scss';

const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID!;

interface GoogleSignInProps {
    onGoogleSuccess: (credential: string) => Promise<void>;
}

export default function GoogleSignIn({ onGoogleSuccess }: GoogleSignInProps) {
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const [provider, setProvider] = useState<"loading" | "ready" | "failed">("loading");

    useEffect(() => {
        if (provider !== "loading") return;
        const timer = window.setTimeout(() => setProvider("failed"), 8000);
        return () => window.clearTimeout(timer);
    }, [provider, attempt]);

    const handleSuccess = async (credentialResponse: CredentialResponse) => {
        setLoading(true);
        setError(null);

        try {
            const idToken = credentialResponse.credential;
            if (!idToken) {
                throw new Error('No credential received from Google');
            }

            // Pass the credential to parent component
            await onGoogleSuccess(idToken);
        } catch (err) {
            console.error('Google Sign-In Error:', err);
            setError('Failed to process Google Sign-In. Please try again.');
        } finally {
            setLoading(false);
        }
    };

    const handleError = () => {
        setError('Google Sign-In failed. Please try again.');
    };

    return (
        <GoogleOAuthProvider
            key={attempt}
            clientId={GOOGLE_CLIENT_ID}
            onScriptLoadSuccess={() => setProvider("ready")}
            onScriptLoadError={() => setProvider("failed")}
        >
            <div className={styles.signIn}>
                {error && (
                    <div role="alert" className={styles.error}>
                        {error}
                    </div>
                )}

                {provider === "loading" && <p role="status">Loading Google sign-in…</p>}
                {provider === "failed" && (
                    <div className={styles.error}>
                        <p role="alert">Google sign-in couldn’t load.</p>
                        <button type="button" className={styles.retry} onClick={() => {
                            setError(null);
                            setProvider("loading");
                            setAttempt(value => value + 1);
                        }}>Retry Google sign-in</button>
                    </div>
                )}
                {provider === "ready" && <div className={loading ? styles.processing : undefined}>
                    <GoogleLogin
                        onSuccess={handleSuccess}
                        onError={handleError}
                        theme="filled_black"
                        size="large"
                        text="signin_with"
                        shape="rectangular"
                    />
                </div>}

                {loading && (
                    <div role="status">
                        Processing...
                    </div>
                )}
            </div>
        </GoogleOAuthProvider>
    );
}
