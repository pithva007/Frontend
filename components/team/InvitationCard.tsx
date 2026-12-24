"use client";

import ActionConfirmation, { useActionConfirmation } from "@/components/ui/ActionConfirmation/ActionConfirmation";
import { getToken } from "@/lib/auth/token";

import { getErrorMessage } from '@/lib/utils/errors';
import { useState } from 'react';
import styles from './InvitationCard.module.scss';
import { Invitation } from '@/types';

interface Props {
    invitation: Invitation;
    onAccept: (invitationId: string) => Promise<void>;
    onReject: (invitationId: string) => Promise<void>;
}

export default function InvitationCard({ invitation, onAccept, onReject }: Props) {
    const { requestConfirmation, confirmationProps } = useActionConfirmation(getToken);
    const [isProcessing, setIsProcessing] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const handleAccept = async () => {
        setIsProcessing(true);
        setError(null);

        try {
            await onAccept(invitation.id);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setIsProcessing(false);
        }
    };

    const handleReject = async () => {
        setIsProcessing(true);
        setError(null);

        try {
            await onReject(invitation.id);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setIsProcessing(false);
        }
    };

    const teamName = typeof invitation.teamId === 'string'
        ? 'Team'
        : invitation.teamId.name || 'Unknown Team';

    const inviterName = typeof invitation.invitedBy === 'string'
        ? 'Someone'
        : invitation.invitedBy?.fullName || 'Someone';

    return (
        <div className={styles.invitationCard}>
            <div className={styles.details}>
                <span className={styles.teamName}>{teamName}</span>
                <span className={styles.inviter}>(from {inviterName})</span>
            </div>

            <div className={styles.actions}>
                <button
                    className={`${styles.button}`}
                    onClick={handleAccept}
                    disabled={isProcessing}
                >
                    {isProcessing ? '...' : 'ACCEPT'}
                </button>
                <button
                    className={`${styles.button} ${styles.rejectButton}`}
                    onClick={event => requestConfirmation(event.currentTarget, {
                        title: 'Reject invitation?',
                        description: `You will decline the invitation to join ${teamName}.`,
                        confirmLabel: 'Reject invitation',
                        destructive: true,
                        onConfirm: handleReject,
                    })}
                    disabled={isProcessing}
                >
                    REJECT
                </button>
            </div>

            <ActionConfirmation {...confirmationProps} confirmDisabled={isProcessing} />

            {error && (
                <div className={styles.error} role="alert">{error}</div>
            )}
        </div>
    );
}
