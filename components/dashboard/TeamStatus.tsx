"use client";

import ActionConfirmation, { useActionConfirmation } from "@/components/ui/ActionConfirmation/ActionConfirmation";
import { getToken } from "@/lib/auth/token";

import { getErrorMessage } from "@/lib/utils/errors";
import { useState } from "react";
import { Team, User, getUserId, Invitation } from "@/types";
import { removeMember, cancelInvitation } from "@/lib/api/team";
import styles from "./TeamStatus.module.scss";

interface TeamStatusProps {
  team: Team;
  invitations?: Invitation[];
  isLeader: boolean;
  onMemberRemoved?: () => void;
}

export default function TeamStatus({
  team,
  invitations = [],
  isLeader,
  onMemberRemoved,
}: TeamStatusProps) {
  const { requestConfirmation, confirmationProps } = useActionConfirmation(getToken);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Handle populated members array
  const members = team.members;

  const handleRemoveMember = async (memberId: string) => {
    setRemovingId(memberId);
    setError(null);

    try {
      await removeMember(memberId);
      if (onMemberRemoved) {
        onMemberRemoved();
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setRemovingId(null);
    }
  };

  const handleCancelInvitation = async (invitationId: string) => {
    setRemovingId(invitationId);
    setError(null);

    try {
      await cancelInvitation(invitationId);
      if (onMemberRemoved) {
        onMemberRemoved();
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <div className={styles.container}>
      <ActionConfirmation {...confirmationProps} confirmDisabled={!isLeader || !!removingId} />
      {error && <div role="alert" className={styles.error}>{error}</div>}

      {(members as User[]).map((member) => {
        const leaderId = getUserId(team.leaderId);
        const isMemberLeader = member.id === leaderId;
        const canRemove = isLeader && team.status === "OPEN" && !isMemberLeader;

        return (
          <div key={member.id} className={styles.memberCard}>
            <div className={styles.memberInfo}>
              <div className={styles.details}>
                <span className={styles.name}>{member.fullName}</span>
                <span className={styles.email}>{member.email}</span>
              </div>
            </div>

            {(isMemberLeader || canRemove) && (
              <div className={styles.actions}>
                {isMemberLeader && (
                  <span className={styles.leaderBadge}>Leader</span>
                )}

                {canRemove && (
                  <button
                    type="button"
                    onClick={event => requestConfirmation(event.currentTarget, {
                      title: "Remove team member?",
                      description: `${member.fullName} will lose access to this team.`,
                      confirmLabel: "Remove member",
                      destructive: true,
                      onConfirm: () => handleRemoveMember(member.id),
                    })}
                    disabled={!!removingId}
                    className={styles.removeButton}
                  >
                    {removingId === member.id ? "Removing..." : "Remove"}
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })}

      {/* Pending Invitations */}
      {invitations &&
        invitations.map((invite) => {
          const inviteId = invite.id || invite._id || "";
          return (
            <div
              key={inviteId || invite.email}
              className={`${styles.memberCard} ${styles.pendingCard}`}
            >
              <div className={styles.memberInfo}>
                <div className={styles.details}>
                  <span className={styles.name}>{invite.email}</span>
                  <span className={styles.email}>Invitation Sent</span>
                </div>
              </div>

              <div className={styles.actions}>
                <span className={styles.pendingBadge}>Pending</span>

                {isLeader && (
                  <button
                    type="button"
                    onClick={event => requestConfirmation(event.currentTarget, {
                      title: "Cancel pending invitation?",
                      description: `The invitation sent to ${invite.email} will no longer be valid.`,
                      confirmLabel: "Cancel invitation",
                      destructive: true,
                      onConfirm: () => handleCancelInvitation(inviteId),
                    })}
                    disabled={!!removingId}
                    className={styles.removeButton}
                  >
                    {removingId === inviteId ? "Removing..." : "Remove"}
                  </button>
                )}
              </div>
            </div>
          );
        })}
    </div>
  );
}
