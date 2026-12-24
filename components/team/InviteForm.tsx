"use client";

import { getErrorMessage } from '@/lib/utils/errors';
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
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className={styles.inlineForm}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1rem' }}>
                <div>
                    {showTitle && <h2 className={styles.title}>Invite Team Member</h2>}
                    <p className={styles.inviteDescription}>
                        Enter the email address of the person you want to invite.
                    </p>
                </div>
                {onCancel && (
                    <button
                        onClick={onCancel}
                        style={{
                            background: 'none',
                            border: 'none',
                            fontSize: '2rem',
                            cursor: 'pointer',
                            color: '#64748b',
                            lineHeight: 1,
                            padding: '0 0.5rem'
                        }}
                    >
                        ×
                    </button>
                )}
            </div>

            <form onSubmit={handleSubmit}>
                {error && (
                    <div className={styles.errorMessage} role="alert">{error}</div>
                )}

                <div className={`${styles.inputGroup} ${styles.inviteEmail}`}>
                    <label className={styles.label} htmlFor="invite-email">Email address</label>
                    <div className={styles.valueWrapper}>
                        <input
                            id="invite-email"
                            type="email"
                            className={styles.input}
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="friend@example.com"
                            required
                            disabled={loading}
                        />
                    </div>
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
