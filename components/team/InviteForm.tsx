"use client";

import { useState, FormEvent } from 'react';
import { inviteMember } from '@/lib/api/team';
import styles from './TeamCreationModal.module.scss';

interface InviteFormProps {
    onInviteSuccess?: () => void;
    onCancel?: () => void;
    showTitle?: boolean;
}

export default function InviteForm({ onInviteSuccess, onCancel, showTitle = true }: InviteFormProps) {
    const [email, setEmail] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const handleSubmit = async (e: FormEvent) => {
        e.preventDefault();

        if (!email.trim()) {
            setError('Email is required');
            return;
        }

        setLoading(true);
        setError(null);

        try {
            await inviteMember(email.trim());
            setEmail('');
            if (onInviteSuccess) {
                onInviteSuccess();
            }
        } catch (err: any) {
            setError(err.response?.data?.message || err.message || 'Failed to send invitation');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className={styles.inlineForm}>
            <div className={styles.inlineFormHeader}>
                <div className={styles.inlineFormIntro}>
                    {showTitle && <h2 className={styles.formHeading}>Invite Team Member</h2>}
                    <p className={styles.formSubtitle}>
                        Enter the email address of the person you want to invite.
                    </p>
                </div>
                {onCancel && (
                    <button
                        type="button"
                        onClick={onCancel}
                        aria-label="Close invite form"
                        className={styles.inlineCloseButton}
                        disabled={loading}
                    >
                        ×
                    </button>
                )}
            </div>

            <form onSubmit={handleSubmit} className={styles.formStack}>
                {error && (
                    <div role="alert" className={styles.errorMessage}>{error}</div>
                )}

                <div className={styles.inputGroup}>
                    <label htmlFor="invite-member-email" className={styles.label}>
                        Email Address
                    </label>
                    <input
                        id="invite-member-email"
                        type="email"
                        className={styles.input}
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="friend@example.com"
                        required
                        disabled={loading}
                        autoFocus={Boolean(onCancel)}
                    />
                </div>

                <div className={styles.modalFooter}>
                    <button
                        type="submit"
                        className={`${styles.button} ${styles.createButton}`}
                        disabled={loading}
                    >
                        {loading ? 'Sending...' : 'Send Invitation'}
                    </button>

                    {onCancel && (
                        <button
                            type="button"
                            className={`${styles.button} ${styles.cancelButton}`}
                            onClick={onCancel}
                            disabled={loading}
                        >
                            Cancel
                        </button>
                    )}
                </div>
            </form>
        </div>
    );
}
