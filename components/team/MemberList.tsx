"use client";

import ActionConfirmation, { useActionConfirmation } from "@/components/ui/ActionConfirmation/ActionConfirmation";
import { getToken } from "@/lib/auth/token";

import { MAX_TEAM_SIZE } from '@/lib/config/team';
import { useState } from 'react';
import { User } from '@/types';
import { removeMember } from '@/lib/api/team';
import { getErrorMessage, isDeadlineError } from '@/lib/utils/errors';
import styles from '@/styles/shared-page.module.scss';

interface MemberListProps {
    members: User[];
    leaderId: string;
    isUserLeader: boolean;
    canEdit: boolean;
    onMemberRemoved?: () => void;
}

export default function MemberList({ members, leaderId, isUserLeader, canEdit, onMemberRemoved }: MemberListProps) {
    const { requestConfirmation, confirmationProps } = useActionConfirmation(getToken);
    const [removing, setRemoving] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    const handleRemove = async (memberId: string) => {
        setRemoving(memberId);
        setError(null);

        try {
            await removeMember(memberId);

            if (onMemberRemoved) {
                onMemberRemoved();
            }
        } catch (err) {
            console.error('Remove Member Error:', err);

            if (isDeadlineError(err)) {
                setError('Cannot remove members. The team edit deadline has passed.');
            } else {
                setError(getErrorMessage(err));
            }
        } finally {
            setRemoving(null);
        }
    };

    return (
        <div className={styles.billboardCard}>
            <div className={styles.border}></div>
            <div className={styles.content}>
                <h3 className={styles.cardHeader}>
                    Team Members ({members.length}/{MAX_TEAM_SIZE})
                </h3>

                <ActionConfirmation {...confirmationProps} confirmDisabled={!canEdit || !isUserLeader || !!removing} />

                {error && (
                    <div role="alert" className={styles.errorBanner}>
                        {error}
                    </div>
                )}

                <div className={styles.memberRoster}>
                    {members.map((member) => (
                        <div
                            key={member.id}
                            className={styles.memberRow}
                        >
                            <div className={styles.memberIdentity}>
                                <div className={styles.memberAvatar}>
                                    {member.profilePicture ? (
                                        <img
                                            src={member.profilePicture}
                                            alt={member.fullName}
                                            className={styles.memberPicture}
                                        />
                                    ) : (
                                        <div className={styles.memberInitial}>
                                            <span className={styles.memberInitialText}>
                                                {member.fullName.charAt(0)}
                                            </span>
                                        </div>
                                    )}
                                </div>

                                <div className={styles.memberDetails}>
                                    <div className={styles.memberHeading}>
                                        <p className={styles.memberName}>{member.fullName}</p>
                                        {member.id === leaderId && (
                                            <span className={styles.memberLeader}>
                                                LEADER
                                            </span>
                                        )}
                                    </div>
                                    <p className={styles.memberEmail}>{member.email}</p>
                                </div>
                            </div>

                            {isUserLeader && member.id !== leaderId && canEdit && (
                                <button
                                    onClick={event => requestConfirmation(event.currentTarget, {
                                        title: 'Remove team member?',
                                        description: `${member.fullName} will lose access to this team.`,
                                        confirmLabel: 'Remove member',
                                        destructive: true,
                                        onConfirm: () => handleRemove(member.id),
                                    })}
                                    disabled={removing !== null}
                                    className={styles.memberRemove}
                                >
                                    {removing === member.id ? 'Removing...' : 'Remove'}
                                </button>
                            )}
                        </div>
                    ))}

                    {members.length === 0 && (
                        <p className={styles.memberEmail}>No members yet</p>
                    )}
                </div>
            </div>
        </div>
    );
}
