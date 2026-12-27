"use client";

import { MAX_TEAM_SIZE, MIN_TEAM_SIZE } from "@/lib/config/team";
import styles from "./TeamSizeIndicator.module.scss";

interface TeamSizeIndicatorProps {
  memberCount: number;
  pendingCount?: number;
}

export default function TeamSizeIndicator({
  memberCount,
  pendingCount = 0,
}: TeamSizeIndicatorProps) {
  const clampedMembers = Math.max(0, Math.min(memberCount, MAX_TEAM_SIZE));
  const clampedPending = Math.max(
    0,
    Math.min(pendingCount, MAX_TEAM_SIZE - clampedMembers)
  );
  const available = Math.max(0, MAX_TEAM_SIZE - clampedMembers - clampedPending);

  const isEligible = clampedMembers >= MIN_TEAM_SIZE;
  const isFull = clampedMembers >= MAX_TEAM_SIZE;
  const needed = Math.max(0, MIN_TEAM_SIZE - clampedMembers);

  const statusText = !isEligible
    ? `Need ${needed} more to be eligible`
    : isFull
    ? "Team is full"
    : "Team is eligible";

  const summaryParts = [`${clampedMembers} joined`];
  if (clampedPending > 0) {
    summaryParts.push(`${clampedPending} pending`);
  }
  if (!isFull) {
    summaryParts.push(`${available} ${available === 1 ? "spot" : "spots"} open`);
  }

  const slots = Array.from({ length: MAX_TEAM_SIZE }, (_, index) => {
    const isFilled = index < clampedMembers;
    const isPending = !isFilled && index < clampedMembers + clampedPending;

    let slotClass = styles.slotEmpty;
    if (isFilled) {
      slotClass = isEligible ? styles.slotFilledValid : styles.slotFilledProgress;
    } else if (isPending) {
      slotClass = styles.slotPending;
    }

    return <span key={index} className={`${styles.slot} ${slotClass}`} />;
  });

  return (
    <div
      className={styles.wrapper}
      aria-label={`Team size: ${clampedMembers} of ${MAX_TEAM_SIZE} members, minimum ${MIN_TEAM_SIZE}, maximum ${MAX_TEAM_SIZE}`}
    >
      <div className={styles.header}>
        <div className={styles.statusGroup}>
          {!isEligible ? (
            <svg
              className={`${styles.icon} ${styles.iconWarning}`}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="8" x2="12" y2="12" />
              <line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
          ) : (
            <svg
              className={`${styles.icon} ${styles.iconSuccess}`}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="10" />
              <path d="m9 12 2 2 4-4" />
            </svg>
          )}
          <span
            className={`${styles.statusTitle} ${
              !isEligible ? styles.textWarning : styles.textSuccess
            }`}
          >
            {statusText}
          </span>
        </div>

        <span className={styles.limits}>
          Min {MIN_TEAM_SIZE} · Max {MAX_TEAM_SIZE}
        </span>
      </div>

      <div className={styles.slotsRow}>{slots}</div>

      <p className={styles.summary}>{summaryParts.join(" · ")}</p>
    </div>
  );
}
